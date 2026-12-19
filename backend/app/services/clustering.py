"""Question extraction, semantic clustering, canonicalization, and CSV export.

Extracts real buyer questions from `SourcePost`, clusters semantically with
TF-IDF cosine similarity + AgglomerativeClustering, runs a Gemini LLM
canonicalization & deduplication pass to produce 30 distinct, non-overlapping
question groups, ranks by frequency + recency decay, persists `QuestionCluster`
and `ClusterMember`, and exports `output/questions.csv` with EXACT columns:
    group_id,question,mentions,latest_date,example_urls
"""

from __future__ import annotations

import csv
import json
import math
import re
from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

import numpy as np
from sklearn.cluster import AgglomerativeClustering
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_distances
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.logging import get_logger
from app.models.cluster_member import ClusterMember
from app.models.question_cluster import QuestionCluster
from app.models.source_post import SourcePost

logger = get_logger(__name__)

TARGET_GROUP_COUNT = 30
DEFAULT_OUTPUT_PATH = Path(__file__).resolve().parents[3] / "output" / "questions.csv"

_QUESTION_TRIGGER_RE = re.compile(
    r"(\?|\b(how|what|which|why|when|is|are|does|do|can|should|anyone|recommend|suggest|best|better|vs|versus|alternative)\b)",
    re.IGNORECASE,
)


@dataclass
class ExtractedQuestion:
    post: SourcePost
    question_text: str
    posted_at: datetime


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def extract_buyer_question(post: SourcePost) -> str:
    """Extract the clearest buyer question/intent sentence from a SourcePost."""
    title = (post.title or "").strip()
    body = (post.content or "").strip()

    if title and "?" in title and len(title) >= 15:
        return re.sub(r"\s+", " ", title)[:280]

    # Look for a clear interrogative sentence in body
    if body:
        sentences = re.split(r"(?<=[.?!])\s+", re.sub(r"\s+", " ", body))
        for s in sentences:
            s = s.strip()
            if s.endswith("?") and 18 <= len(s) <= 260:
                return f"{title} — {s}" if title and len(title) < 90 else s

    cleaned = re.sub(r"\s+", " ", title or body)[:280]
    return cleaned


def _recency_weight(posted_at: datetime, now: datetime, half_life_days: float = 90.0) -> float:
    age_days = max(0.0, (now - _ensure_utc(posted_at)).total_seconds() / 86400.0)
    return math.exp(-age_days / half_life_days)


def _strip_json_fences(text: str) -> str:
    text = text.strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    return text.strip()


def _llm_canonicalize_groups(
    raw_clusters: List[Dict[str, Any]],
    target_count: int = TARGET_GROUP_COUNT,
) -> Optional[List[Dict[str, Any]]]:
    """Use Gemini to rewrite raw clusters into distinct, non-overlapping canonical buyer questions."""
    if not settings.has_real_gemini_key:
        logger.warning("GEMINI_API_KEY not configured; skipping LLM canonicalization pass.")
        return None

    try:
        from google import genai
        from google.genai import types
    except ImportError:
        logger.warning("google-genai not installed; skipping LLM canonicalization pass.")
        return None

    client = genai.Client(
        api_key=settings.gemini_api_key,
        http_options=types.HttpOptions(timeout=60000),
    )

    compact_input = []
    for idx, rc in enumerate(raw_clusters):
        samples = [m.question_text[:180] for m in rc["members"][:5]]
        compact_input.append(
            {
                "raw_id": idx,
                "count": len(rc["members"]),
                "sample_posts": samples,
            }
        )

    prompt = (
        f"You are analyzing real Reddit hair-fall / hair-growth buyer questions.\n"
        f"Below are {len(compact_input)} preliminary text clusters (with `raw_id`, `count`, and sample posts).\n"
        f"Group/merge any overlapping raw clusters and produce EXACTLY {target_count} distinct, non-overlapping "
        f"canonical buyer question groups covering the highest-signal topics (if there are fewer distinct topics, "
        f"split broad clusters cleanly by intent so every raw_id is assigned to exactly one group).\n\n"
        f"Rules:\n"
        f"- Each canonical `question` must be a crisp, natural buyer question (under 110 chars), no brand spam.\n"
        f"- ZERO medical claims in labels/questions (never say 'cures', 'treats alopecia', 'regrows hair', etc.).\n"
        f"- Assign each `raw_id` (0..{len(compact_input) - 1}) to at least one group's `raw_ids` list, preferably once.\n"
        f"- Return ONLY a valid JSON array of {target_count} objects with keys:\n"
        f'  [{{"label": "short topic label (2-4 words)", "question": "Canonical buyer question?", "raw_ids": [0, 3]}}]\n\n'
        f"Preliminary clusters:\n{json.dumps(compact_input, ensure_ascii=False)}"
    )

    try:
        response = client.models.generate_content(
            model="gemini-3.5-flash-lite",
            contents=prompt,
            config=types.GenerateContentConfig(
                temperature=0.0,
                response_mime_type="application/json",
            ),
        )
        raw_text = _strip_json_fences(response.text or "")
        parsed = json.loads(raw_text)
        if isinstance(parsed, list) and len(parsed) >= 10:
            return parsed
        logger.warning("Unexpected Gemini canonicalization output length: %s", type(parsed))
        return None
    except Exception as exc:
        logger.warning("Gemini canonicalization failed (%s); falling back to deterministic labels.", exc)
        return None


def _build_deterministic_label(texts: Sequence[str]) -> Tuple[str, str]:
    joined = " ".join(texts)
    if not joined.strip():
        return "Hair Care", "What hair care routine helps manage hair fall?"
    vec = TfidfVectorizer(stop_words="english", max_features=5, ngram_range=(1, 2))
    try:
        mat = vec.fit_transform(texts)
        scores = np.asarray(mat.sum(axis=0)).ravel()
        terms = vec.get_feature_names_out()
        top_terms = [terms[i] for i in scores.argsort()[::-1][:3]]
        label = " / ".join(t.title() for t in top_terms[:2]) or "Hair Fall"
    except Exception:
        label = "Hair Fall"

    # Prefer the shortest clear question text among members
    q_candidates = [t for t in texts if t.endswith("?") and 20 <= len(t) <= 130]
    canonical = min(q_candidates, key=len) if q_candidates else sorted(texts, key=len)[len(texts) // 2][:140]
    return label[:180], canonical


def cluster_and_export(
    db: Session,
    output_csv: Path = DEFAULT_OUTPUT_PATH,
    target_groups: int = TARGET_GROUP_COUNT,
) -> Dict[str, Any]:
    """Run semantic clustering over SourcePost, persist to DB, and write output/questions.csv."""
    posts: List[SourcePost] = (
        db.query(SourcePost).order_by(SourcePost.posted_at.desc()).all()
    )
    if not posts:
        raise RuntimeError("No SourcePost records found. Run ingestion before clustering.")

    items: List[ExtractedQuestion] = []
    for p in posts:
        qtext = extract_buyer_question(p)
        if qtext and len(qtext) >= 15:
            items.append(ExtractedQuestion(post=p, question_text=qtext, posted_at=_ensure_utc(p.posted_at)))

    if not items:
        raise RuntimeError("No usable question texts extracted from SourcePost.")

    # Vectorize with TF-IDF + cosine distance for semantic grouping
    corpus = [f"{it.question_text} {(it.post.content or '')[:300]}" for it in items]
    vectorizer = TfidfVectorizer(
        stop_words="english",
        ngram_range=(1, 2),
        max_features=4000,
        min_df=1,
        sublinear_tf=True,
    )
    tfidf_matrix = vectorizer.fit_transform(corpus)
    dist_matrix = cosine_distances(tfidf_matrix)

    # Create slightly more raw clusters than target_groups so LLM can merge overlapping ones cleanly
    n_items = len(items)
    raw_k = min(n_items, max(target_groups, min(55, max(target_groups + 10, n_items // 4))))

    if n_items <= 2:
        labels = np.zeros(n_items, dtype=int)
    else:
        clustering = AgglomerativeClustering(
            n_clusters=raw_k,
            metric="precomputed",
            linkage="average",
        )
        labels = clustering.fit_predict(dist_matrix)

    # Compute cluster centroids & member similarities
    dense = tfidf_matrix.toarray()
    grouped_indices: Dict[int, List[int]] = defaultdict(list)
    for idx, lbl in enumerate(labels):
        grouped_indices[int(lbl)].append(idx)

    raw_clusters: List[Dict[str, Any]] = []
    for lbl, idxs in grouped_indices.items():
        centroid = dense[idxs].mean(axis=0)
        norm_c = np.linalg.norm(centroid) or 1.0
        members = [items[i] for i in idxs]
        sims = []
        for i in idxs:
            norm_v = np.linalg.norm(dense[i]) or 1.0
            sims.append(float(np.dot(dense[i], centroid) / (norm_v * norm_c)))
        raw_clusters.append({"raw_label": lbl, "members": members, "similarities": sims, "indices": idxs})

    raw_clusters.sort(key=lambda c: len(c["members"]), reverse=True)

    # LLM canonicalization & deduplication pass
    llm_groups = _llm_canonicalize_groups(raw_clusters, target_count=target_groups)

    final_groups: List[Dict[str, Any]] = []
    used_post_ids: set = set()

    if llm_groups:
        for g in llm_groups:
            raw_ids = g.get("raw_ids") or []
            merged_members: List[ExtractedQuestion] = []
            merged_sims: List[float] = []
            for rid in raw_ids:
                if isinstance(rid, int) and 0 <= rid < len(raw_clusters):
                    for m, s in zip(raw_clusters[rid]["members"], raw_clusters[rid]["similarities"]):
                        if m.post.id not in used_post_ids:
                            merged_members.append(m)
                            merged_sims.append(s)
                            used_post_ids.add(m.post.id)
            if not merged_members:
                continue
            final_groups.append(
                {
                    "label": str(g.get("label") or "Hair Care Topic")[:180],
                    "canonical_question": str(g.get("question") or merged_members[0].question_text).strip(),
                    "members": merged_members,
                    "similarities": merged_sims,
                }
            )

        # Attach any unassigned raw clusters to their closest existing group (or keep top ones)
        for rc in raw_clusters:
            remaining = [
                (m, s)
                for m, s in zip(rc["members"], rc["similarities"])
                if m.post.id not in used_post_ids
            ]
            if not remaining:
                continue
            if len(final_groups) < target_groups:
                lbl_text, canon_text = _build_deterministic_label([m.question_text for m, _ in remaining])
                final_groups.append(
                    {
                        "label": lbl_text,
                        "canonical_question": canon_text,
                        "members": [m for m, _ in remaining],
                        "similarities": [s for _, s in remaining],
                    }
                )
                for m, _ in remaining:
                    used_post_ids.add(m.post.id)
            else:
                # Merge into the group whose text has highest word overlap
                rem_words = set(" ".join(m.question_text.lower() for m, _ in remaining).split())
                best_idx = max(
                    range(len(final_groups)),
                    key=lambda gi: len(
                        rem_words & set(final_groups[gi]["canonical_question"].lower().split())
                    ),
                )
                for m, s in remaining:
                    final_groups[best_idx]["members"].append(m)
                    final_groups[best_idx]["similarities"].append(s)
                    used_post_ids.add(m.post.id)
    else:
        for rc in raw_clusters:
            lbl_text, canon_text = _build_deterministic_label([m.question_text for m in rc["members"]])
            final_groups.append(
                {
                    "label": lbl_text,
                    "canonical_question": canon_text,
                    "members": rc["members"],
                    "similarities": rc["similarities"],
                }
            )

    # Ensure canonical questions are distinct (disambiguate exact duplicates)
    seen_q: set = set()
    for g in final_groups:
        q = g["canonical_question"].strip()
        if q.lower() in seen_q:
            q = f"{q} ({g['label']})"
        seen_q.add(q.lower())
        g["canonical_question"] = q

    # Rank by frequency + recency decay
    now = datetime.now(timezone.utc)
    for g in final_groups:
        members: List[ExtractedQuestion] = g["members"]
        freq = len(members)
        recency_sum = sum(_recency_weight(m.posted_at, now) for m in members)
        avg_recency = recency_sum / max(freq, 1)
        latest_dt = max(m.posted_at for m in members)
        # Composite demand score: combines volume and recency
        demand_score = round((freq * 1.0) + (recency_sum * 1.5), 4)
        g["frequency"] = freq
        g["recency_score"] = int(round(min(100.0, avg_recency * 100.0)))
        g["demand_score"] = demand_score
        g["latest_date"] = latest_dt.strftime("%Y-%m-%d")
        # Unique real Reddit URLs, sorted newest first
        seen_urls: List[str] = []
        for m in sorted(members, key=lambda x: x.posted_at, reverse=True):
            if m.post.url and m.post.url not in seen_urls:
                seen_urls.append(m.post.url)
        g["example_urls"] = seen_urls[:5]

    final_groups.sort(key=lambda g: (g["demand_score"], g["frequency"], g["latest_date"]), reverse=True)
    top_groups = final_groups[:target_groups]

    # Persist atomically (replace previous clustering snapshot cleanly so reruns don't duplicate)
    db.query(ClusterMember).delete()
    db.query(QuestionCluster).delete()
    db.flush()

    created_clusters: List[QuestionCluster] = []
    for rank_idx, g in enumerate(top_groups, start=1):
        meta = {
            "group_id": rank_idx,
            "latest_date": g["latest_date"],
            "demand_score": g["demand_score"],
            "example_urls": g["example_urls"],
            "subreddits": sorted({m.post.subreddit for m in g["members"] if m.post.subreddit}),
        }
        cluster = QuestionCluster(
            canonical_question=g["canonical_question"],
            cluster_label=g["label"],
            frequency=g["frequency"],
            recency_score=g["recency_score"],
            member_count=g["frequency"],
            meta_data=json.dumps(meta, ensure_ascii=False),
        )
        db.add(cluster)
        db.flush()

        seen_member_post_ids: set = set()
        for m, sim in zip(g["members"], g["similarities"]):
            if m.post.id in seen_member_post_ids:
                continue
            seen_member_post_ids.add(m.post.id)
            db.add(
                ClusterMember(
                    cluster_id=cluster.id,
                    source_post_id=m.post.id,
                    question_text=m.question_text,
                    similarity_score=int(round(max(0.0, min(1.0, sim)) * 100)),
                )
            )
        created_clusters.append(cluster)

    db.commit()

    # Export EXACT CSV contract: group_id,question,mentions,latest_date,example_urls
    output_csv.parent.mkdir(parents=True, exist_ok=True)
    with output_csv.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.writer(fh)
        writer.writerow(["group_id", "question", "mentions", "latest_date", "example_urls"])
        for rank_idx, g in enumerate(top_groups, start=1):
            writer.writerow(
                [
                    rank_idx,
                    g["canonical_question"],
                    g["frequency"],
                    g["latest_date"],
                    "|".join(g["example_urls"]),
                ]
            )

    logger.info(
        "Clustering complete: %d source posts -> %d groups exported to %s",
        len(posts),
        len(top_groups),
        output_csv,
    )
    return {
        "source_posts_processed": len(posts),
        "raw_clusters": len(raw_clusters),
        "groups_saved": len(created_clusters),
        "used_llm_canonicalization": llm_groups is not None,
        "output_csv": str(output_csv),
    }

