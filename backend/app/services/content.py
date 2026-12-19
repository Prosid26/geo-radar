"""Opportunity Scoring & Publish-Ready Content Draft Generation for GEO Radar.

Scores opportunities from real DB signals:
  - Reddit demand (`QuestionCluster.frequency` + recency decay)
  - Pilgrim Share-of-Voice gap across latest `ModelAnswer` / `BrandMention` rows

Generates 3 publish-ready Markdown drafts in `output/content/` for the top 3 gaps:
  1. Structured GEO FAQ + JSON-LD `FAQPage`
  2. Educational Blog Section
  3. Comparison / Buyer's Guide

Links real `discoverpilgrim.com` URLs and real source Reddit threads. Runs every draft
through the 2-layer Medical Claims Compliance Linter (`compliance.py`) until `passed=True`,
and saves `ContentDraft` + `ComplianceCheck`.
"""

from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from uuid import UUID

from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.logging import get_logger
from app.models.benchmark_question import BenchmarkQuestion
from app.models.brand import Brand
from app.models.brand_mention import BrandMention
from app.models.content_draft import ContentDraft
from app.models.model_answer import ModelAnswer
from app.models.question_cluster import QuestionCluster
from app.services.compliance import lint_and_enforce_draft

logger = get_logger(__name__)

DEFAULT_CONTENT_DIR = Path(__file__).resolve().parents[3] / "output" / "content"


def _token_set(text: str) -> set:
    return {
        w
        for w in re.findall(r"[a-z0-9]+", (text or "").lower())
        if len(w) >= 3 and w not in {"the", "and", "for", "with", "what", "how", "are", "best", "india", "hair"}
    }


def _pilgrim_products(db: Session) -> Tuple[str, List[Dict[str, Any]]]:
    pilgrim = db.query(Brand).filter(Brand.is_target == "true").first()
    domain = pilgrim.domain if (pilgrim and pilgrim.domain) else "discoverpilgrim.com"
    products: List[Dict[str, Any]] = []
    if pilgrim and pilgrim.meta_data:
        try:
            meta = json.loads(pilgrim.meta_data)
            products = meta.get("products") or []
        except Exception:
            products = []
    return domain, products


def _pick_relevant_product(topic_text: str, products: List[Dict[str, Any]], domain: str) -> Dict[str, Any]:
    lowered = topic_text.lower()
    if any(k in lowered for k in ("rosemary", "oil", "oiling")):
        for p in products:
            if "rosemary" in p.get("name", "").lower():
                return p
    if any(k in lowered for k in ("shampoo", "wash", "hard water", "sulfate", "frizz", "keratin", "patua")):
        for p in products:
            if "shampoo" in p.get("name", "").lower():
                return p
    if any(k in lowered for k in ("scrub", "buildup", "flaky", "dandruff", "exfoliat")):
        for p in products:
            if "scrub" in p.get("name", "").lower():
                return p
    if products:
        return products[0]
    return {
        "name": "Pilgrim Hair Care Collection",
        "site_url": f"https://{domain}",
    }


def score_opportunities(db: Session) -> List[Dict[str, Any]]:
    """Compute ranked opportunity gaps combining Reddit demand + Pilgrim SoV gap."""
    clusters: List[QuestionCluster] = (
        db.query(QuestionCluster)
        .order_by(desc(QuestionCluster.frequency), desc(QuestionCluster.recency_score))
        .all()
    )
    pilgrim = db.query(Brand).filter(Brand.is_target == "true").first()
    competitors = db.query(Brand).filter(Brand.is_competitor == "true").all()
    domain, products = _pilgrim_products(db)

    # Latest SoV per benchmark question (batched: 2 queries instead of N+1)
    questions = db.query(BenchmarkQuestion).all()
    all_answers = db.query(ModelAnswer).all()
    answers_by_q: Dict[Any, List[ModelAnswer]] = {}
    for ans in all_answers:
        answers_by_q.setdefault(ans.benchmark_question_id, []).append(ans)
    all_mentions = db.query(BrandMention.answer_id, BrandMention.brand_id).all()
    mentions_by_ans: Dict[Any, set] = {}
    for ans_id, brand_id in all_mentions:
        mentions_by_ans.setdefault(ans_id, set()).add(brand_id)
    competitor_ids = {c.id for c in competitors}

    q_stats: List[Dict[str, Any]] = []
    for q in questions:
        answers = answers_by_q.get(q.id, [])
        total_ans = len(answers)
        pilgrim_mentions = 0
        comp_mentions = 0
        for ans in answers:
            b_ids = mentions_by_ans.get(ans.id, set())
            if pilgrim and pilgrim.id in b_ids:
                pilgrim_mentions += 1
            if b_ids & competitor_ids:
                comp_mentions += 1
        pilgrim_rate = (pilgrim_mentions / total_ans) if total_ans else 0.0
        comp_rate = (comp_mentions / total_ans) if total_ans else 0.0
        q_stats.append(
            {
                "question": q.question,
                "tokens": _token_set(q.question),
                "total_answers": total_ans,
                "pilgrim_rate": pilgrim_rate,
                "comp_rate": comp_rate,
            }
        )

    opportunities: List[Dict[str, Any]] = []
    for c in clusters:
        meta: Dict[str, Any] = {}
        if c.meta_data:
            try:
                meta = json.loads(c.meta_data)
            except Exception:
                meta = {}
        c_tokens = _token_set(f"{c.canonical_question} {c.cluster_label or ''}")

        # Match closest benchmark question by token overlap
        best_match = None
        best_overlap = 0
        for qs in q_stats:
            overlap = len(c_tokens & qs["tokens"])
            if overlap > best_overlap:
                best_overlap = overlap
                best_match = qs

        if best_match and best_overlap >= 1 and best_match["total_answers"] > 0:
            pilgrim_sov = best_match["pilgrim_rate"]
            comp_sov = best_match["comp_rate"]
            matched_benchmark = best_match["question"]
        else:
            # No benchmark overlap or no answers yet -> conservative gap baseline
            pilgrim_sov = 0.0
            comp_sov = 0.0
            matched_benchmark = None

        gap_factor = round(1.0 - pilgrim_sov, 3)
        demand_score = float(meta.get("demand_score") or (c.frequency + c.recency_score / 25.0))
        opportunity_score = round(demand_score * (0.6 + 0.8 * gap_factor + 0.3 * comp_sov), 3)
        product = _pick_relevant_product(c.canonical_question, products, domain)

        opportunities.append(
            {
                "cluster_id": str(c.id),
                "group_id": meta.get("group_id"),
                "canonical_question": c.canonical_question,
                "cluster_label": c.cluster_label,
                "reddit_mentions": c.frequency,
                "recency_score": c.recency_score,
                "latest_date": meta.get("latest_date"),
                "example_urls": meta.get("example_urls") or [],
                "matched_benchmark_question": matched_benchmark,
                "pilgrim_sov_rate": round(pilgrim_sov, 3),
                "competitor_sov_rate": round(comp_sov, 3),
                "gap_score": gap_factor,
                "opportunity_score": opportunity_score,
                "recommended_product": product.get("name"),
                "target_url": product.get("site_url") or f"https://{domain}",
            }
        )

    opportunities.sort(key=lambda o: (o["opportunity_score"], o["reddit_mentions"]), reverse=True)
    return opportunities


def _generate_draft_markdown(
    draft_type: str,
    opportunity: Dict[str, Any],
    domain: str,
    all_products: List[Dict[str, Any]],
) -> Tuple[str, str]:
    """Generate a cosmetic-safe Markdown draft via Gemini grounded in real URLs."""
    from google import genai
    from google.genai import types

    if not settings.has_real_gemini_key:
        raise RuntimeError("GEMINI_API_KEY is required to generate content drafts.")

    client = genai.Client(
        api_key=settings.gemini_api_key,
        http_options=types.HttpOptions(timeout=60000),
    )
    question = opportunity["canonical_question"]
    target_url = opportunity["target_url"]
    product_name = opportunity["recommended_product"]
    reddit_urls = opportunity.get("example_urls") or []
    reddit_block = "\n".join(f"- {u}" for u in reddit_urls[:4]) or "- (Source cluster from Indian hair-care communities)"
    products_block = "\n".join(
        f"- {p.get('name')} ({p.get('site_url', f'https://{domain}')})" for p in all_products
    )

    if draft_type == "faq":
        format_instructions = (
            "Write a **Structured GEO FAQ Page** in Markdown.\n"
            "- Start with `# H1` title, a 2-sentence direct answer block optimized for AI citations, "
            "and 5 crisp Q&A pairs directly addressing Indian shoppers' real concerns.\n"
            "- Include a valid fenced ```json block containing a schema.org `FAQPage` JSON-LD object "
            "with matching `mainEntity` questions & answers.\n"
            "- Include a `## Sources & Community Threads` section listing the exact Reddit URLs provided."
        )
        title_prefix = "FAQ:"
    elif draft_type == "blog":
        format_instructions = (
            "Write an **Educational Blog Section** in Markdown (~450–650 words).\n"
            "- Include `# H1`, concise key-takeaways bullets at the top (great for AI overview extraction), "
            "practical ingredient context (Redensyl, AnaGain, Spanish Rosemary, Biotin, Keratin/Patuá as cosmetic care), "
            "Indian climate / hard-water routine tips, and a balanced note about consulting a dermatologist for persistent shedding.\n"
            "- Include a `## Sources & Community Threads` section listing the exact Reddit URLs provided."
        )
        title_prefix = "Guide:"
    else:
        format_instructions = (
            "Write a **Comparison / Buyer's Guide** in Markdown.\n"
            "- Include `# H1`, a clean Markdown comparison table comparing approaches/categories/key cosmetic attributes "
            "(e.g., Lightweight Water-Based Actives Serum vs Nourishing Rosemary Oil vs Sulfate-Free Gentle Cleanser vs Scalp Exfoliating Scrub), "
            "a 'How to Choose for Your Scalp & Routine' checklist for Indian shoppers, and transparent pros/cons.\n"
            "- Include a `## Sources & Community Threads` section listing the exact Reddit URLs provided."
        )
        title_prefix = "Buyer's Guide:"

    prompt = (
        f"You are a senior cosmetic content strategist writing publish-ready GEO/AEO content for **Pilgrim** (`{domain}`).\n\n"
        f"TARGET BUYER QUESTION (from real Reddit demand, {opportunity['reddit_mentions']} mentions):\n"
        f"\"{question}\"\n\n"
        f"PILGRIM PRIMARY PRODUCT TO LINK NATURALLY (never invent other URLs):\n"
        f"- {product_name}: {target_url}\n\n"
        f"ADDITIONAL VERIFIED PILGRIM LINKS (optional):\n{products_block}\n\n"
        f"REAL REDDIT SOURCE THREADS TO CITE VERBATIM (do NOT invent or alter URLs):\n{reddit_block}\n\n"
        f"FORMAT:\n{format_instructions}\n\n"
        f"STRICT COMPLIANCE RULES (ZERO EXCEPTIONS):\n"
        f"- Cosmetic-care positioning ONLY. NEVER make medical claims.\n"
        f"- FORBIDDEN phrases: 'cures hair fall', 'regrows hair', 'treats alopecia', 'stops baldness', "
        f"'prevents baldness', 'reverses balding', 'blocks DHT', 'permanent cure', 'FDA approved', '100% effective'.\n"
        f"- USE cosmetic-safe phrasing: 'supports fuller-looking hair', 'helps reduce breakage', "
        f"'nourishes the scalp and roots', 'cleanses buildup', 'helps manage the appearance of thinning hair'.\n"
        f"- Add a brief `> **Cosmetic Care Note:**` disclaimer at the end noting results vary and cosmetic "
        f"products are not intended to diagnose, treat, or cure medical hair loss conditions.\n"
        f"- Do NOT invent statistics, clinical percentages, or fake URLs.\n"
        f"- Output ONLY the Markdown document."
    )

    resp = client.models.generate_content(
        model="gemini-3.5-flash-lite",
        contents=prompt,
        config=types.GenerateContentConfig(temperature=0.2),
    )
    body = (resp.text or "").strip()
    first_h1 = re.search(r"^#\s+(.+)$", body, flags=re.MULTILINE)
    title = first_h1.group(1).strip() if first_h1 else f"{title_prefix} {question}"
    return title, body


def _slugify(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return slug[:60] or "draft"


def generate_top_content_drafts(
    db: Session,
    output_dir: Path = DEFAULT_CONTENT_DIR,
    top_n: int = 3,
) -> Dict[str, Any]:
    """Generate, compliance-lint (auto-rewriting if needed), save to DB, and export 3 Markdown drafts."""
    opportunities = score_opportunities(db)
    if not opportunities:
        raise RuntimeError("No QuestionCluster opportunities found. Run clustering first.")

    domain, products = _pilgrim_products(db)
    draft_specs = [
        ("faq", "01_geo_faq"),
        ("blog", "02_educational_blog"),
        ("comparison", "03_comparison_buyers_guide"),
    ][:top_n]

    output_dir.mkdir(parents=True, exist_ok=True)
    # Remove any older generated files in output/content/ so exactly the latest 3 drafts remain cleanly
    for old in output_dir.glob("*.md"):
        old.unlink()

    selected = opportunities[: len(draft_specs)]
    results: List[Dict[str, Any]] = []

    for idx, (opp, (dtype, file_prefix)) in enumerate(zip(selected, draft_specs), start=1):
        title, content = _generate_draft_markdown(dtype, opp, domain, products)

        draft = ContentDraft(
            cluster_id=UUID(opp["cluster_id"]),
            draft_type=dtype,
            title=title,
            content=content,
            target_url=opp["target_url"],
            status="draft",
            compliance_status="pending",
            meta_data=json.dumps(
                {
                    "rank": idx,
                    "source_question": opp["canonical_question"],
                    "opportunity_score": opp["opportunity_score"],
                    "reddit_mentions": opp["reddit_mentions"],
                    "pilgrim_sov_rate": opp["pilgrim_sov_rate"],
                    "example_urls": opp["example_urls"],
                },
                ensure_ascii=False,
            ),
        )
        db.add(draft)
        db.commit()
        db.refresh(draft)

        # Run 2-layer compliance linter with auto-rewrite until passed=True
        lint_report = lint_and_enforce_draft(db, draft, max_rewrites=3, use_llm_layer=True)

        filename = f"{file_prefix}_{_slugify(opp['cluster_label'] or opp['canonical_question'])}.md"
        file_path = output_dir / filename
        file_path.write_text(draft.content + "\n", encoding="utf-8")

        meta = json.loads(draft.meta_data or "{}")
        meta["output_file"] = str(file_path)
        meta["filename"] = filename
        draft.meta_data = json.dumps(meta, ensure_ascii=False)
        db.commit()

        results.append(
            {
                "draft_id": str(draft.id),
                "draft_type": dtype,
                "title": draft.title,
                "target_url": draft.target_url,
                "output_file": str(file_path),
                "compliance_status": draft.compliance_status,
                "compliance_report": lint_report,
            }
        )
        logger.info(
            "Generated draft [%d/%d] (%s): %s | compliance=%s",
            idx,
            len(draft_specs),
            dtype,
            filename,
            draft.compliance_status,
        )

    return {"drafts_generated": len(results), "output_dir": str(output_dir), "drafts": results}
