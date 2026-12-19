"""Two-layer Medical Claims Compliance Linter with auto-rewrite loop.

Layer 1: Deterministic regex blocklist catching prohibited medical, therapeutic,
         curative, and absolute-guarantee hair-care claims.
Layer 2: Gemini cosmetic-safety review catching implied medical/drug claims.

Auto-rewrites drafts into cosmetic-safe copy until `passed=True` (max 3 attempts),
persisting `ComplianceCheck` rows and updating `ContentDraft.compliance_status`.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.logging import get_logger
from app.models.compliance_check import ComplianceCheck
from app.models.content_draft import ContentDraft

logger = get_logger(__name__)

# Layer 1 — deterministic regex blocklist (case-insensitive)
PROHIBITED_CLAIM_PATTERNS: List[Tuple[str, str, str]] = [
    ("cures_hair_loss", r"\bcures?\s+(?:hair\s*(?:fall|loss)|baldness|alopecia|dandruff|thinning)\b", "critical"),
    ("regrows_hair", r"\bregrows?\s+(?:lost\s+)?hair\b", "critical"),
    ("hair_regrowth_claim", r"\bguaranteed\s+hair\s*(?:growth|regrowth)\b", "critical"),
    ("treats_alopecia", r"\btreats?\s+(?:alopecia|androgenetic\s+alopecia|telogen\s+effluvium|hair\s*loss|baldness|medical\s+conditions?)\b", "critical"),
    ("stops_baldness", r"\bstops?\s+(?:baldness|balding|hair\s*loss\s+permanently|genetic\s+hair\s*loss)\b", "critical"),
    ("prevents_baldness", r"\bprevents?\s+(?:baldness|alopecia|pattern\s+baldness)\b", "critical"),
    ("reverses_balding", r"\breverses?\s+(?:baldness|balding|hair\s*loss|receding\s+hairline)\b", "critical"),
    ("permanent_cure", r"\bpermanent(?:ly)?\s+(?:cure|solution|fix|eliminates?\s+hair\s*fall|stops?\s+hair\s*fall)\b", "critical"),
    ("fda_approved_cosmetic", r"\bfda[\s-]approved\b", "high"),
    ("medical_grade_cure", r"\b(?:clinically\s+proven\s+to\s+cure|medical[\s-]grade\s+treatment|prescription[\s-]strength)\b", "high"),
    ("zero_hair_fall", r"\b(?:zero|100%\s*no|completely\s+eliminates?|totally\s+stops?)\s+hair\s*(?:fall|loss)\b", "high"),
    ("blocks_dht", r"\b(?:blocks?|inhibits?|eliminates?)\s+dht\b", "high"),
    ("cures_generic", r"\b(?:medically\s+treats?|heals?\s+follicles|diagnoses?)\b", "high"),
]


@dataclass
class LintResult:
    passed: bool
    violations: List[Dict[str, str]] = field(default_factory=list)
    severity: str = "low"
    details: Dict[str, Any] = field(default_factory=dict)


def _strip_json_fences(text: str) -> str:
    text = text.strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    return text.strip()


def run_regex_lint(text: str) -> LintResult:
    """Layer 1: deterministic blocklist check."""
    violations: List[Dict[str, str]] = []
    highest = "low"
    order = {"low": 0, "medium": 1, "high": 2, "critical": 3}

    for rule_id, pattern, severity in PROHIBITED_CLAIM_PATTERNS:
        for match in re.finditer(pattern, text, flags=re.IGNORECASE):
            # Ignore if the phrase appears inside an explicit negation/disclaimer like
            # "does not cure hair fall" or "not intended to diagnose, treat, or cure ..."
            clause_start = max(
                0,
                text.rfind(".", 0, match.start()) + 1,
                text.rfind("\n", 0, match.start()) + 1,
                match.start() - 100,
            )
            prefix = text[clause_start : match.start()].lower()
            if re.search(
                r"\b(not\s+intended\s+to|do\s+not|does\s+not|doesn't|cannot|won't|never|avoid|without)\b",
                prefix,
            ):
                continue
            snippet_start = max(0, match.start() - 25)
            snippet_end = min(len(text), match.end() + 25)
            violations.append(
                {
                    "rule": rule_id,
                    "match": match.group(0),
                    "severity": severity,
                    "context": text[snippet_start:snippet_end].replace("\n", " "),
                }
            )
            if order[severity] > order[highest]:
                highest = severity

    return LintResult(
        passed=len(violations) == 0,
        violations=violations,
        severity=highest if violations else "low",
        details={"layer": "regex_blocklist", "rules_checked": len(PROHIBITED_CLAIM_PATTERNS)},
    )


def run_llm_cosmetic_lint(text: str) -> LintResult:
    """Layer 2: Gemini cosmetic-safety compliance review."""
    if not settings.has_real_gemini_key:
        return LintResult(
            passed=True,
            violations=[],
            severity="low",
            details={"layer": "cosmetic_safety_llm", "skipped": "GEMINI_API_KEY missing"},
        )

    from google import genai
    from google.genai import types

    client = genai.Client(
        api_key=settings.gemini_api_key,
        http_options=types.HttpOptions(timeout=45000),
    )
    prompt = (
        "You are a cosmetic regulatory compliance reviewer for India (ASCI / cosmetic-only hair care).\n"
        "Review the Markdown content below for ANY medical, drug, or therapeutic claims.\n"
        "DISALLOWED claims (must fail):\n"
        "- Claims that a cosmetic product cures, treats, heals, reverses, or prevents hair loss, alopecia, baldness, or medical conditions.\n"
        "- Promises of regrowing lost hair, blocking DHT, stopping hair fall permanently, or guaranteed efficacy.\n"
        "- Presenting cosmetic ingredients (Redensyl, AnaGain, Rosemary, Biotin, Keratin) as medicines or equal to prescription Minoxidil/Finasteride.\n\n"
        "ALLOWED cosmetic phrasing (must pass):\n"
        "- 'supports fuller-looking hair', 'helps reduce breakage', 'nourishes the scalp', 'cleanses buildup', "
        "'helps manage the appearance of thinning hair', 'designed for daily scalp care'.\n"
        "- Balanced mentions that persistent/severe hair loss should be discussed with a dermatologist.\n"
        "- Explicit disclaimers stating cosmetic products do NOT cure hair fall or treat alopecia.\n\n"
        "Return ONLY valid JSON with keys:\n"
        '{"passed": true|false, "severity": "low|medium|high|critical", "violations": [{"phrase": "...", "reason": "..."}]}\n\n'
        f"CONTENT:\n{text[:12000]}"
    )

    try:
        resp = client.models.generate_content(
            model="gemini-3.5-flash-lite",
            contents=prompt,
            config=types.GenerateContentConfig(
                temperature=0.0,
                response_mime_type="application/json",
            ),
        )
        data = json.loads(_strip_json_fences(resp.text or "{}"))
        violations = data.get("violations") or []
        passed = bool(data.get("passed", len(violations) == 0)) and len(violations) == 0
        severity = str(data.get("severity") or ("high" if not passed else "low"))
        return LintResult(
            passed=passed,
            violations=violations,
            severity=severity,
            details={"layer": "cosmetic_safety_llm", "model": "gemini-3.5-flash-lite"},
        )
    except Exception as exc:
        logger.warning("LLM compliance check error: %s", exc)
        return LintResult(
            passed=False,
            violations=[{"rule": "llm_error", "reason": str(exc)}],
            severity="medium",
            details={"layer": "cosmetic_safety_llm", "error": str(exc)},
        )


def _rewrite_cosmetic_safe(content: str, violations: List[Dict[str, Any]]) -> str:
    """Ask Gemini to rewrite violating phrasing into cosmetic-safe copy while preserving structure."""
    if not settings.has_real_gemini_key:
        # Deterministic sanitization fallback when no key exists
        sanitized = content
        for _, pattern, _ in PROHIBITED_CLAIM_PATTERNS:
            sanitized = re.sub(pattern, "helps support the appearance of healthier hair", sanitized, flags=re.IGNORECASE)
        return sanitized

    from google import genai
    from google.genai import types

    client = genai.Client(
        api_key=settings.gemini_api_key,
        http_options=types.HttpOptions(timeout=45000),
    )
    prompt = (
        "Rewrite the Markdown draft below so that it passes strict cosmetic-only compliance "
        "(ZERO medical, curative, drug, or regrowth claims).\n"
        "Preserve ALL formatting, headings, JSON-LD blocks, and real URLs exactly.\n"
        "Replace every flagged phrase with cosmetic-safe wording such as:\n"
        "- 'supports fuller-looking hair'\n"
        "- 'helps reduce hair breakage'\n"
        "- 'nourishes the scalp and roots'\n"
        "- 'helps manage the appearance of thinning hair'\n\n"
        f"FLAGGED VIOLATIONS:\n{json.dumps(violations, ensure_ascii=False)}\n\n"
        f"DRAFT:\n{content}\n\n"
        "Return ONLY the revised Markdown content."
    )
    resp = client.models.generate_content(
        model="gemini-3.5-flash-lite",
        contents=prompt,
        config=types.GenerateContentConfig(temperature=0.0),
    )
    return (resp.text or content).strip()


def lint_and_enforce_draft(
    db: Session,
    draft: ContentDraft,
    max_rewrites: int = 3,
    use_llm_layer: bool = True,
) -> Dict[str, Any]:
    """Run 2-layer compliance lint on a ContentDraft, auto-rewriting until passed."""
    attempts = 0
    final_regex = LintResult(passed=False)
    final_llm = LintResult(passed=True)
    rewrites_performed = 0

    for attempt in range(max_rewrites + 1):
        attempts = attempt + 1
        final_regex = run_regex_lint(draft.content)
        final_llm = run_llm_cosmetic_lint(draft.content) if use_llm_layer else LintResult(
            passed=True, details={"layer": "cosmetic_safety_llm", "skipped": "disabled"}
        )

        if final_regex.passed and final_llm.passed:
            break

        if attempt < max_rewrites:
            combined_violations = final_regex.violations + final_llm.violations
            logger.info(
                "Compliance lint failed for draft '%s' (attempt %d): %d violations; auto-rewriting.",
                draft.title,
                attempts,
                len(combined_violations),
            )
            draft.content = _rewrite_cosmetic_safe(draft.content, combined_violations)
            rewrites_performed += 1

    # Record latest ComplianceCheck rows
    db.add(
        ComplianceCheck(
            content_draft_id=draft.id,
            check_type="medical_claims_regex",
            passed="true" if final_regex.passed else "false",
            violations=json.dumps(final_regex.violations, ensure_ascii=False),
            severity=final_regex.severity,
            details=json.dumps({**final_regex.details, "attempts": attempts, "rewrites": rewrites_performed}),
        )
    )
    db.add(
        ComplianceCheck(
            content_draft_id=draft.id,
            check_type="cosmetic_safety_llm",
            passed="true" if final_llm.passed else "false",
            violations=json.dumps(final_llm.violations, ensure_ascii=False),
            severity=final_llm.severity,
            details=json.dumps({**final_llm.details, "attempts": attempts, "rewrites": rewrites_performed}),
        )
    )

    overall_passed = final_regex.passed and final_llm.passed
    draft.compliance_status = "passed" if overall_passed else "failed"
    draft.status = "reviewed" if overall_passed else "draft"
    db.commit()
    db.refresh(draft)

    return {
        "draft_id": str(draft.id),
        "title": draft.title,
        "passed": overall_passed,
        "attempts": attempts,
        "rewrites_performed": rewrites_performed,
        "regex_passed": final_regex.passed,
        "llm_passed": final_llm.passed,
        "violations": final_regex.violations + final_llm.violations,
    }

