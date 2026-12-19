"""Multi-model Share of Voice (SoV) benchmarking & Citation extraction.

Queries all active `BenchmarkQuestion` rows across 2 models at temperature=0
with a fixed neutral Indian-shopper prompt (never mentions any brand name):
  - Model 1: Gemini (`gemini-2.5-flash`) with Google Search Grounding enabled
             -> extracts real grounded web URLs into `Citation`.
  - Model 2: OpenRouter (`meta-llama/llama-3.3-70b-instruct:free` with fallback
             to other free OpenRouter models on rate limit/404) via `openai` SDK
             -> extracts inline URLs into `Citation`.

Deterministically detects brand mentions via case-insensitive regex with word
boundaries across each Brand's name + configured aliases. Saves `ModelAnswer`,
`BrandMention` (with rank and sentiment), and `Citation`.

Appends (never overwrites prior runs) to `output/share_of_voice.csv` with EXACT columns:
    run_date,model,brand,answers_mentioning,total_questions
"""

from __future__ import annotations

import csv
import json
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.logging import get_logger
from app.models.benchmark_question import BenchmarkQuestion
from app.models.brand import Brand
from app.models.brand_mention import BrandMention
from app.models.citation import Citation
from app.models.model_answer import ModelAnswer
from app.models.pipeline_run import PipelineRun, PipelineStatus

logger = get_logger(__name__)

GEMINI_MODEL = "gemini-3.5-flash-lite"
OPENROUTER_MODELS_FALLBACK: Tuple[str, ...] = (
    "nvidia/nemotron-3-ultra-550b-a55b:free",
    "google/gemma-4-31b-it:free",
    "google/gemma-4-26b-a4b-it:free",
    "z-ai/glm-5.3:free",
    "nvidia/nemotron-3.5-lightning:free",
)

NEUTRAL_SYSTEM_PROMPT = (
    "You are a knowledgeable, unbiased hair-care advisor answering questions from shoppers in India. "
    "Give concise, practical, evidence-aware answers covering relevant product categories, ingredients, "
    "and widely available Indian brands where helpful. Do not make medical claims or claim cosmetic "
    "products cure diseases. Cite credible sources/URLs where relevant."
)

DEFAULT_SOV_CSV = Path(__file__).resolve().parents[3] / "output" / "share_of_voice.csv"

_URL_RE = re.compile(r"https?://[^\s\)\]>\"'`]+", re.IGNORECASE)
_POSITIVE_WORDS = re.compile(
    r"\b(best|great|good|popular|recommended|effective|lightweight|affordable|trusted|top|favorite|favourite|gentle|well[- ]rated|standout)\b",
    re.IGNORECASE,
)
_NEGATIVE_WORDS = re.compile(
    r"\b(avoid|poor|bad|worst|harsh|overrated|expensive|sticky|greasy|irritat(?:e|ing|ed)|complaint|mixed|weak|disappointing|not\s+recommended)\b",
    re.IGNORECASE,
)

_TRACKING_PARAMS = {
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_term",
    "utm_content",
    "gclid",
    "fbclid",
    "ref",
}


def normalize_url(url: str) -> Tuple[str, str]:
    """Return (normalized_url, domain) stripping tracking params and trailing punctuation."""
    cleaned = url.strip().rstrip(".,;:!?)>\"'")
    parsed = urlparse(cleaned)
    scheme = (parsed.scheme or "https").lower()
    netloc = parsed.netloc.lower()
    if netloc.startswith("www."):
        netloc = netloc[4:]
    # Strip tracking query parameters
    q_pairs = [(k, v) for k, v in parse_qsl(parsed.query) if k.lower() not in _TRACKING_PARAMS]
    path = parsed.path.rstrip("/")
    normalized = urlunparse((scheme, netloc, path, "", urlencode(q_pairs), ""))
    return normalized, netloc


def _brand_aliases(brand: Brand) -> List[str]:
    aliases: List[str] = [brand.name]
    if brand.display_name and brand.display_name not in aliases:
        aliases.append(brand.display_name)
    if brand.meta_data:
        try:
            meta = json.loads(brand.meta_data)
            for a in meta.get("aliases") or []:
                if isinstance(a, str) and a.strip() and a.strip() not in aliases:
                    aliases.append(a.strip())
        except Exception:
            pass
    # Sort longest first so "The Derma Co" matches before shorter overlapping strings
    aliases.sort(key=len, reverse=True)
    return aliases


def _compile_brand_pattern(brand: Brand) -> re.Pattern:
    aliases = _brand_aliases(brand)
    escaped = [re.escape(a) for a in aliases]
    # Use word boundaries carefully so "WOW" matches "WOW" but not "wowing" or "show"
    return re.compile(r"(?<![A-Za-z0-9])(" + "|".join(escaped) + r")(?![A-Za-z0-9])", re.IGNORECASE)


def _infer_sentiment(snippet: str) -> str:
    pos = len(_POSITIVE_WORDS.findall(snippet))
    neg = len(_NEGATIVE_WORDS.findall(snippet))
    if pos > neg:
        return "positive"
    if neg > pos:
        return "negative"
    return "neutral"


def detect_brand_mentions(
    answer_text: str, brands: Sequence[Brand]
) -> List[Dict[str, Any]]:
    """Deterministically detect brand mentions, count, context snippet, rank, and sentiment."""
    detections: List[Dict[str, Any]] = []
    for brand in brands:
        pattern = _compile_brand_pattern(brand)
        matches = list(pattern.finditer(answer_text))
        if not matches:
            continue
        first = matches[0]
        start = max(0, first.start() - 60)
        end = min(len(answer_text), first.end() + 100)
        snippet = re.sub(r"\s+", " ", answer_text[start:end]).strip()
        detections.append(
            {
                "brand": brand,
                "mention_count": len(matches),
                "first_pos": first.start(),
                "context_snippet": snippet,
                "sentiment": _infer_sentiment(snippet),
            }
        )
    # Assign deterministic mention rank by first appearance order (1 = mentioned first)
    detections.sort(key=lambda d: d["first_pos"])
    for rank, det in enumerate(detections, start=1):
        det["rank"] = rank
    return detections


def extract_inline_citations(text: str) -> List[Dict[str, Any]]:
    """Extract unique HTTP(S) URLs embedded in model text."""
    seen: set = set()
    citations: List[Dict[str, Any]] = []
    for pos, match in enumerate(_URL_RE.finditer(text or ""), start=1):
        raw_url = match.group(0).rstrip(".,;:!?)>\"'")
        if len(raw_url) < 10:
            continue
        norm, domain = normalize_url(raw_url)
        if not domain or "." not in domain or norm in seen:
            continue
        seen.add(norm)
        citations.append(
            {
                "url": raw_url,
                "normalized_url": norm,
                "domain": domain,
                "title": domain,
                "position": len(citations) + 1,
            }
        )
    return citations


def query_gemini_grounded(
    question_text: str,
    retries: int = 2,
    allow_grounding: bool = True,
) -> Tuple[str, List[Dict[str, Any]], Dict[str, Any]]:
    """Query Gemini (`gemini-3.5-flash-lite`) at temperature=0 with Google Search Grounding."""
    from google import genai
    from google.genai import types

    if not settings.has_real_gemini_key:
        raise RuntimeError("GEMINI_API_KEY is not configured in backend/.env")

    client = genai.Client(
        api_key=settings.gemini_api_key,
        http_options=types.HttpOptions(timeout=45000),
    )
    prompt = f"Question from a shopper in India:\n{question_text}"
    last_exc: Optional[Exception] = None
    use_grounding = allow_grounding
    grounding_fallback_reason: Optional[str] = None if allow_grounding else "google_search_grounding_429_quota"

    for attempt in range(retries + 1):
        t0 = time.monotonic()
        try:
            cfg = types.GenerateContentConfig(
                system_instruction=NEUTRAL_SYSTEM_PROMPT,
                temperature=0.0,
                tools=[types.Tool(google_search=types.GoogleSearch())] if use_grounding else None,
            )
            response = client.models.generate_content(
                model=GEMINI_MODEL,
                contents=prompt,
                config=cfg,
            )
            latency_ms = int((time.monotonic() - t0) * 1000)
            text = (response.text or "").strip()

            # Extract Google Search Grounding citations
            citations: List[Dict[str, Any]] = []
            seen_norm: set = set()
            candidates = getattr(response, "candidates", None) or []
            if candidates and use_grounding:
                gm = getattr(candidates[0], "grounding_metadata", None)
                chunks = getattr(gm, "grounding_chunks", None) or []
                for chunk in chunks:
                    web = getattr(chunk, "web", None)
                    if not web:
                        continue
                    uri = getattr(web, "uri", None)
                    title = getattr(web, "title", None)
                    if not uri:
                        continue
                    norm, domain = normalize_url(uri)
                    if not domain or norm in seen_norm:
                        continue
                    seen_norm.add(norm)
                    citations.append(
                        {
                            "url": uri,
                            "normalized_url": norm,
                            "domain": title if (title and "." in title and " " not in title) else domain,
                            "title": title,
                            "position": len(citations) + 1,
                        }
                    )

            # Supplement with any inline URLs inside answer text
            for inline in extract_inline_citations(text):
                if inline["normalized_url"] not in seen_norm:
                    seen_norm.add(inline["normalized_url"])
                    inline["position"] = len(citations) + 1
                    citations.append(inline)

            meta: Dict[str, Any] = {
                "model": GEMINI_MODEL,
                "grounding_enabled": use_grounding,
                "grounding_citations_count": len(citations),
                "latency_ms": latency_ms,
                "temperature": 0.0,
            }
            if grounding_fallback_reason:
                meta["grounding_fallback_reason"] = grounding_fallback_reason
            return text, citations, meta
        except Exception as exc:
            last_exc = exc
            err_s = str(exc).lower()
            # Free-tier Gemini keys may return 429 RESOURCE_EXHAUSTED specifically for Search Grounding tool
            if use_grounding and ("429" in err_s or "resource_exhausted" in err_s or "quota" in err_s):
                logger.warning(
                    "Gemini Google Search Grounding quota exceeded (429); "
                    "retrying plain %s without grounding tool.",
                    GEMINI_MODEL,
                )
                use_grounding = False
                grounding_fallback_reason = "google_search_grounding_429_quota"
                continue
            if attempt >= retries:
                raise
            delay = 2.0 * (2 ** attempt)
            logger.warning("Gemini SoV error (%s); retrying in %.1fs", exc, delay)
            time.sleep(delay)

    raise last_exc or RuntimeError("Gemini query failed")


def query_openrouter(
    question_text: str,
    model_candidates: Sequence[str] = OPENROUTER_MODELS_FALLBACK,
    retries_per_model: int = 1,
) -> Tuple[str, str, List[Dict[str, Any]], Dict[str, Any]]:
    """Query OpenRouter via OpenAI SDK with automatic fallback across free models."""
    from openai import OpenAI

    if not settings.has_real_openrouter_key:
        raise RuntimeError("OPENROUTER_API_KEY is not configured in backend/.env")

    client = OpenAI(
        base_url="https://openrouter.ai/api/v1",
        api_key=settings.openrouter_api_key,
        timeout=45.0,
    )

    last_exc: Optional[Exception] = None
    for model_id in model_candidates:
        for attempt in range(retries_per_model + 1):
            t0 = time.monotonic()
            try:
                completion = client.chat.completions.create(
                    model=model_id,
                    temperature=0.0,
                    max_tokens=700,
                    messages=[
                        {"role": "system", "content": NEUTRAL_SYSTEM_PROMPT},
                        {"role": "user", "content": f"Question from a shopper in India:\n{question_text}"},
                    ],
                )
                latency_ms = int((time.monotonic() - t0) * 1000)
                text = (completion.choices[0].message.content or "").strip()
                if not text:
                    raise RuntimeError(f"Empty response from {model_id}")
                citations = extract_inline_citations(text)
                meta = {
                    "model": model_id,
                    "provider": "openrouter",
                    "latency_ms": latency_ms,
                    "temperature": 0.0,
                }
                return model_id, text, citations, meta
            except Exception as exc:
                last_exc = exc
                err_s = str(exc).lower()
                # If model not found/unavailable/rate-limited, move promptly to fallback model
                if "429" in err_s or "rate" in err_s:
                    logger.warning("OpenRouter %s rate-limited (%s); sleeping/trying fallback.", model_id, exc)
                    time.sleep(2.5)
                    break
                if "404" in err_s or "not found" in err_s or "no endpoints" in err_s or "deprecated" in err_s:
                    logger.warning("OpenRouter %s unavailable (%s); trying next fallback.", model_id, exc)
                    break
                if attempt < retries_per_model:
                    time.sleep(1.5)
                    continue
                logger.warning("OpenRouter %s failed (%s); trying next fallback.", model_id, exc)
                break

    raise RuntimeError(f"All OpenRouter fallback models failed: {last_exc}")


def _persist_answer_analysis(
    db: Session,
    run_id,
    model_name: str,
    question: BenchmarkQuestion,
    replicate: int,
    answer_text: str,
    citations: List[Dict[str, Any]],
    meta: Dict[str, Any],
    brands: Sequence[Brand],
) -> Tuple[ModelAnswer, List[Dict[str, Any]]]:
    existing = (
        db.query(ModelAnswer)
        .filter(
            ModelAnswer.run_id == run_id,
            ModelAnswer.model == model_name,
            ModelAnswer.benchmark_question_id == question.id,
            ModelAnswer.replicate == replicate,
        )
        .first()
    )
    if existing is not None:
        existing.answer_text = answer_text
        existing.answer_metadata = json.dumps(meta, ensure_ascii=False)
        answer = existing
        db.query(BrandMention).filter(BrandMention.answer_id == answer.id).delete()
        db.query(Citation).filter(Citation.answer_id == answer.id).delete()
        db.flush()
    else:
        answer = ModelAnswer(
            run_id=run_id,
            model=model_name,
            benchmark_question_id=question.id,
            replicate=replicate,
            answer_text=answer_text,
            answer_metadata=json.dumps(meta, ensure_ascii=False),
        )
        db.add(answer)
        db.flush()

    mentions = detect_brand_mentions(answer_text, brands)
    # Persist rank metadata into answer_metadata as well for easy API access
    rank_map = {str(m["brand"].id): m["rank"] for m in mentions}
    meta["brand_ranks"] = rank_map
    answer.answer_metadata = json.dumps(meta, ensure_ascii=False)

    for m in mentions:
        db.add(
            BrandMention(
                answer_id=answer.id,
                brand_id=m["brand"].id,
                mention_count=m["mention_count"],
                context_snippet=f"[rank={m['rank']}] {m['context_snippet']}",
                sentiment=m["sentiment"],
            )
        )

    for c in citations:
        db.add(
            Citation(
                answer_id=answer.id,
                url=c["url"],
                normalized_url=c["normalized_url"],
                title=c.get("title"),
                domain=c.get("domain"),
                position=c.get("position"),
            )
        )

    db.commit()
    return answer, mentions


def _append_sov_csv(
    csv_path: Path,
    run_date: str,
    rows: List[Tuple[str, str, int, int]],
) -> None:
    """Append (never overwrite) rows to output/share_of_voice.csv."""
    csv_path.parent.mkdir(parents=True, exist_ok=True)
    write_header = not csv_path.exists() or csv_path.stat().st_size == 0
    with csv_path.open("a", newline="", encoding="utf-8") as fh:
        writer = csv.writer(fh)
        if write_header:
            writer.writerow(["run_date", "model", "brand", "answers_mentioning", "total_questions"])
        for model_name, brand_name, mentions_count, total_q in rows:
            writer.writerow([run_date, model_name, brand_name, mentions_count, total_q])


def run_sov_benchmark(
    db: Session,
    run_id=None,
    replicate: int = 1,
    question_limit: Optional[int] = None,
    append_csv: bool = True,
    csv_path: Path = DEFAULT_SOV_CSV,
    include_gemini: bool = True,
    include_openrouter: bool = True,
) -> Dict[str, Any]:
    """Run multi-model SoV benchmarking across active BenchmarkQuestions."""
    brands: List[Brand] = db.query(Brand).order_by(Brand.name.asc()).all()
    if not brands:
        raise RuntimeError("No brands seeded. Run scripts.seed first.")

    q_query = (
        db.query(BenchmarkQuestion)
        .filter(BenchmarkQuestion.is_active == "true")
        .order_by(BenchmarkQuestion.priority.desc(), BenchmarkQuestion.question.asc())
    )
    if question_limit:
        q_query = q_query.limit(question_limit)
    questions: List[BenchmarkQuestion] = q_query.all()
    if not questions:
        raise RuntimeError("No active BenchmarkQuestion rows found. Run scripts.seed first.")

    owns_run = False
    if run_id is None:
        run = PipelineRun(
            status=PipelineStatus.RUNNING,
            meta_data=json.dumps({"step": "sov", "replicate": replicate, "total_questions": len(questions)}),
        )
        db.add(run)
        db.commit()
        db.refresh(run)
        run_id = run.id
        owns_run = True
    else:
        run = db.query(PipelineRun).filter(PipelineRun.id == run_id).first()

    # Track counts per (model_label, brand_name)
    model_counts: Dict[str, Dict[str, int]] = {}
    model_totals: Dict[str, int] = {}
    errors: List[str] = []
    chosen_openrouter_model: Optional[str] = None
    active_or_candidates: List[str] = list(OPENROUTER_MODELS_FALLBACK)
    gemini_allow_grounding = True

    for idx, question in enumerate(questions, start=1):
        # Model 1: Gemini with Google Search Grounding
        if include_gemini:
            try:
                ans_text, cites, meta = query_gemini_grounded(
                    question.question,
                    allow_grounding=gemini_allow_grounding,
                )
                if meta.get("grounding_fallback_reason"):
                    gemini_allow_grounding = False
                _, mentions = _persist_answer_analysis(
                    db, run_id, GEMINI_MODEL, question, replicate, ans_text, cites, meta, brands
                )
                model_counts.setdefault(GEMINI_MODEL, {b.name: 0 for b in brands})
                model_totals[GEMINI_MODEL] = model_totals.get(GEMINI_MODEL, 0) + 1
                for m in mentions:
                    model_counts[GEMINI_MODEL][m["brand"].name] += 1
                logger.info("SoV Gemini [%d/%d] mentions=%d citations=%d", idx, len(questions), len(mentions), len(cites))
            except Exception as exc:
                errors.append(f"gemini q[{idx}]: {exc}")
                logger.error("SoV Gemini failed on question %d: %s", idx, exc)

        # Model 2: OpenRouter (stick to first working free model for consistency across all 25 questions)
        if include_openrouter:
            try:
                ordered_candidates = (
                    [chosen_openrouter_model] + [m for m in active_or_candidates if m != chosen_openrouter_model]
                    if chosen_openrouter_model
                    else active_or_candidates
                )
                used_model, ans_text, cites, meta = query_openrouter(question.question, ordered_candidates)
                if chosen_openrouter_model is None:
                    chosen_openrouter_model = used_model
                # Record under consistent OpenRouter model label if it matches chosen model
                _, mentions = _persist_answer_analysis(
                    db, run_id, used_model, question, replicate, ans_text, cites, meta, brands
                )
                model_counts.setdefault(used_model, {b.name: 0 for b in brands})
                model_totals[used_model] = model_totals.get(used_model, 0) + 1
                for m in mentions:
                    model_counts[used_model][m["brand"].name] += 1
                logger.info("SoV OpenRouter (%s) [%d/%d] mentions=%d", used_model, idx, len(questions), len(mentions))
            except Exception as exc:
                errors.append(f"openrouter q[{idx}]: {exc}")
                logger.error("SoV OpenRouter failed on question %d: %s", idx, exc)

        # Gentle pacing to stay well inside free-tier RPM limits
        time.sleep(1.0)

    run_date = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    csv_rows: List[Tuple[str, str, int, int]] = []
    for model_name, b_map in model_counts.items():
        total_q = model_totals.get(model_name, len(questions))
        for b in brands:
            csv_rows.append((model_name, b.name, b_map.get(b.name, 0), total_q))

    if append_csv and csv_rows:
        _append_sov_csv(csv_path, run_date, csv_rows)

    if owns_run and run is not None:
        run.status = PipelineStatus.COMPLETED if not errors else (
            PipelineStatus.PARTIAL if csv_rows else PipelineStatus.FAILED
        )
        run.completed_at = datetime.now(timezone.utc)
        if errors:
            run.error_message = "; ".join(errors[:5])
        db.commit()

    return {
        "run_id": str(run_id),
        "run_date": run_date,
        "total_questions": len(questions),
        "models_completed": list(model_totals.keys()),
        "model_totals": model_totals,
        "brand_mentions": model_counts,
        "csv_rows_appended": len(csv_rows) if append_csv else 0,
        "csv_path": str(csv_path) if append_csv else None,
        "errors": errors,
    }

