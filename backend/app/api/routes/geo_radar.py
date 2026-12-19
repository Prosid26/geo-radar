"""Overview, Questions, SoV, Opportunities, Content, and Pipeline trigger routes."""

from __future__ import annotations

import json
import re
import threading
import time
from collections import Counter, defaultdict
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Query
from sqlalchemy import desc, func
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.models.benchmark_question import BenchmarkQuestion
from app.models.brand import Brand
from app.models.brand_mention import BrandMention
from app.models.citation import Citation
from app.models.cluster_member import ClusterMember
from app.models.compliance_check import ComplianceCheck
from app.models.content_draft import ContentDraft
from app.models.model_answer import ModelAnswer
from app.models.pipeline_run import PipelineRun, PipelineStatus
from app.models.question_cluster import QuestionCluster
from app.models.source_post import SourcePost

overview_router = APIRouter()
questions_router = APIRouter()
sov_router = APIRouter()
opportunities_router = APIRouter()
content_router = APIRouter()
pipeline_router = APIRouter()

# ---------------------------------------------------------------------------
# Lightweight 300-second in-memory read-through TTL cache
# ---------------------------------------------------------------------------
_CACHE_TTL_SECONDS = 300.0
_cache: Dict[str, Tuple[float, Any]] = {}
_cache_lock = threading.Lock()


def _cache_get(key: str) -> Optional[Any]:
    now = time.monotonic()
    with _cache_lock:
        entry = _cache.get(key)
        if entry is None:
            return None
        expires_at, value = entry
        if now >= expires_at:
            _cache.pop(key, None)
            return None
        return value


def _cache_set(key: str, value: Any, ttl_seconds: float = _CACHE_TTL_SECONDS) -> Any:
    with _cache_lock:
        _cache[key] = (time.monotonic() + ttl_seconds, value)
    return value


def clear_geo_cache() -> None:
    """Invalidate all cached read responses (called after pipeline mutations)."""
    with _cache_lock:
        _cache.clear()


def warm_geo_cache_sync() -> None:
    """Synchronously pre-populate heavy read caches in a background thread."""
    import asyncio
    from app.core.database import SessionLocal
    from app.core.logging import get_logger

    log = get_logger(__name__)
    db = SessionLocal()
    try:
        t0 = time.monotonic()
        # Run coroutine handlers inside an isolated event loop in this worker thread
        async def _populate() -> None:
            await get_bootstrap(fresh=None, db=db)

        asyncio.run(_populate())
        log.info(
            "GEO Radar read cache warmed",
            extra={"elapsed_ms": int((time.monotonic() - t0) * 1000), "entries": len(_cache)},
        )
    except Exception as exc:
        log.warning(f"Cache warmup skipped/failed: {exc}")
    finally:
        db.close()


def _verify_pipeline_secret(x_pipeline_secret: Optional[str] = Header(default=None, alias="X-Pipeline-Secret")):
    """If PIPELINE_SECRET is configured in env, require matching X-Pipeline-Secret header."""
    configured = (settings.pipeline_secret or "").strip()
    if not configured or configured.lower().startswith("your_"):
        return
    if x_pipeline_secret != configured:
        raise HTTPException(status_code=401, detail="Invalid or missing X-Pipeline-Secret header")


def _safe_json(raw: Optional[str]) -> Dict[str, Any]:
    if not raw:
        return {}
    try:
        val = json.loads(raw)
        return val if isinstance(val, dict) else {"value": val}
    except Exception:
        return {}


def _extract_rank(snippet: Optional[str]) -> Optional[int]:
    if not snippet:
        return None
    m = re.match(r"\[rank=(\d+)\]", snippet)
    return int(m.group(1)) if m else None


# ---------------------------------------------------------------------------
# GET /api/bootstrap — single GZipped snapshot hydrating all 7 routes
# ---------------------------------------------------------------------------
@overview_router.get("/bootstrap")
async def get_bootstrap(fresh: Optional[int] = Query(None), db: Session = Depends(get_db)):
    cache_key = "bootstrap"
    if fresh != 1:
        cached = _cache_get(cache_key)
        if cached is not None:
            return cached

    from app.api.routes.pipeline_runs import list_pipeline_runs

    payload = {
        "overview": await get_overview(fresh=fresh, db=db),
        "questions": await list_questions(skip=0, limit=100, fresh=fresh, db=db),
        "sov_summary": await get_sov_summary(run_id=None, fresh=fresh, db=db),
        "citations": await get_sov_citations(limit=300, model=None, fresh=fresh, db=db),
        "answers": await get_sov_answers(skip=0, limit=150, model=None, question_id=None, fresh=fresh, db=db),
        "opportunities": await get_opportunities(limit=15, fresh=fresh, db=db),
        "content": await list_content_drafts(fresh=fresh, db=db),
        "pipeline_runs": await list_pipeline_runs(skip=0, limit=50, status=None, fresh=fresh, db=db),
    }
    return _cache_set(cache_key, payload)


# ---------------------------------------------------------------------------
# GET /api/overview
# ---------------------------------------------------------------------------
@overview_router.get("/overview")
async def get_overview(fresh: Optional[int] = Query(None), db: Session = Depends(get_db)):
    cache_key = "overview"
    if fresh != 1:
        cached = _cache_get(cache_key)
        if cached is not None:
            return cached

    total_posts = db.query(func.count(SourcePost.id)).scalar() or 0
    total_clusters = db.query(func.count(QuestionCluster.id)).scalar() or 0
    total_questions = db.query(func.count(BenchmarkQuestion.id)).scalar() or 0
    total_answers = db.query(func.count(ModelAnswer.id)).scalar() or 0
    total_citations = db.query(func.count(Citation.id)).scalar() or 0
    total_drafts = db.query(func.count(ContentDraft.id)).scalar() or 0
    passed_drafts = (
        db.query(func.count(ContentDraft.id))
        .filter(ContentDraft.compliance_status == "passed")
        .scalar()
        or 0
    )
    total_runs = db.query(func.count(PipelineRun.id)).scalar() or 0
    last_run = db.query(PipelineRun).order_by(desc(PipelineRun.started_at)).first()

    # Pilgrim share of voice (across all stored ModelAnswers in latest completed SoV run or all runs)
    pilgrim = db.query(Brand).filter(Brand.is_target == "true").first()
    pilgrim_sov_pct = 0.0
    if pilgrim and total_answers > 0:
        mentioning = (
            db.query(func.count(func.distinct(BrandMention.answer_id)))
            .filter(BrandMention.brand_id == pilgrim.id)
            .scalar()
            or 0
        )
        pilgrim_sov_pct = round((mentioning / total_answers) * 100.0, 2)

    brands = db.query(Brand).order_by(Brand.is_target.desc(), Brand.name.asc()).all()
    brand_sov: List[Dict[str, Any]] = []
    for b in brands:
        cnt = (
            db.query(func.count(func.distinct(BrandMention.answer_id)))
            .filter(BrandMention.brand_id == b.id)
            .scalar()
            or 0
        )
        brand_sov.append(
            {
                "brand": b.name,
                "is_target": b.is_target == "true",
                "answers_mentioning": cnt,
                "total_answers": total_answers,
                "sov_pct": round((cnt / total_answers) * 100.0, 2) if total_answers else 0.0,
            }
        )

    sub_counts = (
        db.query(SourcePost.subreddit, func.count(SourcePost.id))
        .group_by(SourcePost.subreddit)
        .all()
    )

    return _cache_set(
        cache_key,
        {
            "counts": {
                "source_posts": total_posts,
                "question_clusters": total_clusters,
                "benchmark_questions": total_questions,
                "model_answers": total_answers,
                "citations": total_citations,
                "content_drafts": total_drafts,
                "compliance_passed_drafts": passed_drafts,
                "pipeline_runs": total_runs,
            },
            "pilgrim_sov_pct": pilgrim_sov_pct,
            "brand_sov": brand_sov,
            "subreddits": {sub or "unknown": cnt for sub, cnt in sub_counts},
            "last_run": (
                {
                    "id": str(last_run.id),
                    "status": last_run.status.value if hasattr(last_run.status, "value") else str(last_run.status),
                    "started_at": last_run.started_at.isoformat() if last_run.started_at else None,
                    "completed_at": last_run.completed_at.isoformat() if last_run.completed_at else None,
                }
                if last_run
                else None
            ),
        },
    )


# ---------------------------------------------------------------------------
# GET /api/questions, GET /api/questions/{id}
# ---------------------------------------------------------------------------
@questions_router.get("")
@questions_router.get("/", include_in_schema=False)
async def list_questions(
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    fresh: Optional[int] = Query(None),
    db: Session = Depends(get_db),
):
    cache_key = f"questions:{skip}:{limit}"
    if fresh != 1:
        cached = _cache_get(cache_key)
        if cached is not None:
            return cached

    clusters = (
        db.query(QuestionCluster)
        .order_by(desc(QuestionCluster.frequency), desc(QuestionCluster.recency_score))
        .offset(skip)
        .limit(limit)
        .all()
    )
    items = []
    for c in clusters:
        meta = _safe_json(c.meta_data)
        items.append(
            {
                "id": str(c.id),
                "group_id": meta.get("group_id"),
                "question": c.canonical_question,
                "label": c.cluster_label,
                "mentions": c.frequency,
                "recency_score": c.recency_score,
                "latest_date": meta.get("latest_date"),
                "demand_score": meta.get("demand_score"),
                "example_urls": meta.get("example_urls") or [],
                "subreddits": meta.get("subreddits") or [],
                "created_at": c.created_at.isoformat() if c.created_at else None,
            }
        )
    return _cache_set(cache_key, items)


@questions_router.get("/{cluster_id}")
async def get_question_detail(cluster_id: UUID, db: Session = Depends(get_db)):
    c = db.query(QuestionCluster).filter(QuestionCluster.id == cluster_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Question cluster not found")
    meta = _safe_json(c.meta_data)
    members_rows = (
        db.query(ClusterMember, SourcePost)
        .join(SourcePost, ClusterMember.source_post_id == SourcePost.id)
        .filter(ClusterMember.cluster_id == c.id)
        .order_by(desc(SourcePost.posted_at))
        .all()
    )
    members = []
    for cm, p in members_rows:
        p_meta = _safe_json(p.meta_data)
        raw_body = (p.content or "").strip()
        snippet = (raw_body[:240] + "…") if len(raw_body) > 240 else raw_body
        members.append(
            {
                "source_post_id": str(p.id),
                "question_text": cm.question_text,
                "similarity_score": cm.similarity_score,
                "title": p.title,
                "subreddit": p.subreddit,
                "url": p.url,
                "posted_at": p.posted_at.isoformat() if p.posted_at else None,
                "score": p_meta.get("score"),
                "num_comments": p_meta.get("num_comments"),
                "snippet": snippet,
            }
        )
    return {
        "id": str(c.id),
        "group_id": meta.get("group_id"),
        "question": c.canonical_question,
        "label": c.cluster_label,
        "mentions": c.frequency,
        "recency_score": c.recency_score,
        "latest_date": meta.get("latest_date"),
        "demand_score": meta.get("demand_score"),
        "example_urls": meta.get("example_urls") or [],
        "subreddits": meta.get("subreddits") or [],
        "members": members,
    }


# ---------------------------------------------------------------------------
# GET /api/sov/summary, /api/sov/citations, /api/sov/answers
# ---------------------------------------------------------------------------
@sov_router.get("/summary")
async def get_sov_summary(
    run_id: Optional[UUID] = Query(None),
    fresh: Optional[int] = Query(None),
    db: Session = Depends(get_db),
):
    cache_key = f"sov_summary:{run_id or 'all'}"
    if fresh != 1:
        cached = _cache_get(cache_key)
        if cached is not None:
            return cached

    brands = db.query(Brand).order_by(Brand.is_target.desc(), Brand.name.asc()).all()
    ans_q = db.query(ModelAnswer)
    if run_id:
        ans_q = ans_q.filter(ModelAnswer.run_id == run_id)
    answers = ans_q.all()

    ans_ids = [a.id for a in answers]
    all_bms = (
        db.query(BrandMention).filter(BrandMention.answer_id.in_(ans_ids)).all()
        if ans_ids
        else []
    )
    bms_by_answer: Dict[Any, List[BrandMention]] = defaultdict(list)
    for bm in all_bms:
        bms_by_answer[bm.answer_id].append(bm)

    models_seen = sorted({a.model for a in answers})
    by_model: Dict[str, Any] = {}

    for model_name in models_seen:
        m_answers = [a for a in answers if a.model == model_name]
        total_q = len(m_answers)
        m_bms_by_brand: Dict[Any, List[BrandMention]] = defaultdict(list)
        for a in m_answers:
            for bm in bms_by_answer.get(a.id, []):
                m_bms_by_brand[bm.brand_id].append(bm)
        brand_rows = []
        for b in brands:
            bms = m_bms_by_brand.get(b.id, [])
            cnt = len(bms)
            sentiments = Counter(bm.sentiment or "neutral" for bm in bms)
            ranks = [_extract_rank(bm.context_snippet) for bm in bms]
            valid_ranks = [r for r in ranks if r is not None]
            avg_rank = round(sum(valid_ranks) / len(valid_ranks), 2) if valid_ranks else None
            brand_rows.append(
                {
                    "brand": b.name,
                    "is_target": b.is_target == "true",
                    "answers_mentioning": cnt,
                    "total_questions": total_q,
                    "sov_pct": round((cnt / total_q) * 100.0, 2) if total_q else 0.0,
                    "avg_rank": avg_rank,
                    "sentiments": dict(sentiments),
                }
            )
        by_model[model_name] = {
            "total_answers": total_q,
            "brands": brand_rows,
        }

    runs_with_answers = (
        db.query(PipelineRun)
        .filter(PipelineRun.id.in_({a.run_id for a in answers}))
        .order_by(desc(PipelineRun.started_at))
        .all()
        if answers
        else []
    )
    history = []
    for r in runs_with_answers:
        r_date = r.started_at.strftime("%Y-%m-%d") if r.started_at else None
        r_answers = [a for a in answers if a.run_id == r.id]
        for model_name in sorted({a.model for a in r_answers}):
            m_ans = [a for a in r_answers if a.model == model_name]
            counts_by_brand: Counter = Counter()
            for a in m_ans:
                for bm in bms_by_answer.get(a.id, []):
                    counts_by_brand[bm.brand_id] += 1
            for b in brands:
                history.append(
                    {
                        "run_id": str(r.id),
                        "run_date": r_date,
                        "model": model_name,
                        "brand": b.name,
                        "answers_mentioning": counts_by_brand.get(b.id, 0),
                        "total_questions": len(m_ans),
                    }
                )

    return _cache_set(
        cache_key,
        {
            "total_answers": len(answers),
            "models": models_seen,
            "by_model": by_model,
            "history": history,
        },
    )


@sov_router.get("/citations")
async def get_sov_citations(
    limit: int = Query(100, ge=1, le=500),
    model: Optional[str] = Query(None),
    fresh: Optional[int] = Query(None),
    db: Session = Depends(get_db),
):
    cache_key = f"sov_citations:{limit}:{model or 'all'}"
    if fresh != 1:
        cached = _cache_get(cache_key)
        if cached is not None:
            return cached

    q = (
        db.query(Citation, ModelAnswer, BenchmarkQuestion)
        .join(ModelAnswer, Citation.answer_id == ModelAnswer.id)
        .join(BenchmarkQuestion, ModelAnswer.benchmark_question_id == BenchmarkQuestion.id)
    )
    if model:
        q = q.filter(ModelAnswer.model == model)
    rows = q.order_by(desc(Citation.created_at)).limit(limit).all()

    domain_counts = Counter(c.domain or "unknown" for c, _, _ in rows)
    items = [
        {
            "id": str(c.id),
            "url": c.url,
            "normalized_url": c.normalized_url,
            "domain": c.domain,
            "title": c.title,
            "position": c.position,
            "model": a.model,
            "question": bq.question,
            "created_at": c.created_at.isoformat() if c.created_at else None,
        }
        for c, a, bq in rows
    ]
    return _cache_set(
        cache_key,
        {
            "total": len(items),
            "top_domains": [{"domain": d, "count": cnt} for d, cnt in domain_counts.most_common(25)],
            "citations": items,
        },
    )


@sov_router.get("/answers")
async def get_sov_answers(
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
    model: Optional[str] = Query(None),
    question_id: Optional[UUID] = Query(None),
    fresh: Optional[int] = Query(None),
    db: Session = Depends(get_db),
):
    cache_key = f"sov_answers:{skip}:{limit}:{model or 'all'}:{question_id or 'all'}"
    if fresh != 1:
        cached = _cache_get(cache_key)
        if cached is not None:
            return cached

    brands_by_id = {b.id: b.name for b in db.query(Brand).all()}
    q = db.query(ModelAnswer, BenchmarkQuestion).join(
        BenchmarkQuestion, ModelAnswer.benchmark_question_id == BenchmarkQuestion.id
    )
    if model:
        q = q.filter(ModelAnswer.model == model)
    if question_id:
        q = q.filter(ModelAnswer.benchmark_question_id == question_id)
    rows = q.order_by(desc(ModelAnswer.created_at)).offset(skip).limit(limit).all()

    results = []
    for ans, bq in rows:
        mentions = db.query(BrandMention).filter(BrandMention.answer_id == ans.id).all()
        cites = db.query(Citation).filter(Citation.answer_id == ans.id).all()
        results.append(
            {
                "id": str(ans.id),
                "run_id": str(ans.run_id),
                "model": ans.model,
                "replicate": ans.replicate,
                "question_id": str(bq.id),
                "question": bq.question,
                "category": bq.category,
                "answer_text": ans.answer_text,
                "metadata": _safe_json(ans.answer_metadata),
                "mentions": [
                    {
                        "brand": brands_by_id.get(m.brand_id, str(m.brand_id)),
                        "count": m.mention_count,
                        "rank": _extract_rank(m.context_snippet),
                        "sentiment": m.sentiment,
                        "snippet": m.context_snippet,
                    }
                    for m in mentions
                ],
                "citations": [
                    {"url": c.url, "domain": c.domain, "title": c.title, "position": c.position}
                    for c in cites
                ],
                "created_at": ans.created_at.isoformat() if ans.created_at else None,
            }
        )
    return _cache_set(cache_key, results)


# ---------------------------------------------------------------------------
# GET /api/opportunities
# ---------------------------------------------------------------------------
@opportunities_router.get("")
@opportunities_router.get("/", include_in_schema=False)
async def get_opportunities(
    limit: int = Query(30, ge=1, le=100),
    fresh: Optional[int] = Query(None),
    db: Session = Depends(get_db),
):
    cache_key = f"opportunities:{limit}"
    if fresh != 1:
        cached = _cache_get(cache_key)
        if cached is not None:
            return cached

    from app.services.content import score_opportunities

    opps = score_opportunities(db)
    return _cache_set(cache_key, opps[:limit])


# ---------------------------------------------------------------------------
# GET /api/content, GET /api/content/{id}
# ---------------------------------------------------------------------------
@content_router.get("")
@content_router.get("/", include_in_schema=False)
async def list_content_drafts(fresh: Optional[int] = Query(None), db: Session = Depends(get_db)):
    cache_key = "content_list"
    if fresh != 1:
        cached = _cache_get(cache_key)
        if cached is not None:
            return cached

    drafts = db.query(ContentDraft).order_by(desc(ContentDraft.created_at)).all()
    items = []
    for d in drafts:
        checks = (
            db.query(ComplianceCheck)
            .filter(ComplianceCheck.content_draft_id == d.id)
            .order_by(desc(ComplianceCheck.checked_at))
            .all()
        )
        items.append(
            {
                "id": str(d.id),
                "cluster_id": str(d.cluster_id) if d.cluster_id else None,
                "draft_type": d.draft_type,
                "title": d.title,
                "target_url": d.target_url,
                "status": d.status,
                "compliance_status": d.compliance_status,
                "metadata": _safe_json(d.meta_data),
                "compliance_checks": [
                    {
                        "id": str(ck.id),
                        "check_type": ck.check_type,
                        "passed": ck.passed == "true",
                        "severity": ck.severity,
                        "violations": json.loads(ck.violations) if ck.violations else [],
                        "checked_at": ck.checked_at.isoformat() if ck.checked_at else None,
                    }
                    for ck in checks
                ],
                "created_at": d.created_at.isoformat() if d.created_at else None,
                "updated_at": d.updated_at.isoformat() if d.updated_at else None,
            }
        )
    return _cache_set(cache_key, items)


@content_router.get("/{draft_id}")
async def get_content_draft(draft_id: UUID, db: Session = Depends(get_db)):
    d = db.query(ContentDraft).filter(ContentDraft.id == draft_id).first()
    if not d:
        raise HTTPException(status_code=404, detail="Content draft not found")
    checks = (
        db.query(ComplianceCheck)
        .filter(ComplianceCheck.content_draft_id == d.id)
        .order_by(desc(ComplianceCheck.checked_at))
        .all()
    )
    return {
        "id": str(d.id),
        "cluster_id": str(d.cluster_id) if d.cluster_id else None,
        "draft_type": d.draft_type,
        "title": d.title,
        "content": d.content,
        "target_url": d.target_url,
        "status": d.status,
        "compliance_status": d.compliance_status,
        "metadata": _safe_json(d.meta_data),
        "compliance_checks": [
            {
                "id": str(ck.id),
                "check_type": ck.check_type,
                "passed": ck.passed == "true",
                "severity": ck.severity,
                "violations": json.loads(ck.violations) if ck.violations else [],
                "details": _safe_json(ck.details),
                "checked_at": ck.checked_at.isoformat() if ck.checked_at else None,
            }
            for ck in checks
        ],
        "created_at": d.created_at.isoformat() if d.created_at else None,
        "updated_at": d.updated_at.isoformat() if d.updated_at else None,
    }


# ---------------------------------------------------------------------------
# POST /api/pipeline/{run-all|ingest|cluster|sov|content}
# ---------------------------------------------------------------------------
@pipeline_router.post("/ingest", dependencies=[Depends(_verify_pipeline_secret)])
async def trigger_ingest(db: Session = Depends(get_db)):
    clear_geo_cache()
    run = PipelineRun(status=PipelineStatus.RUNNING, meta_data=json.dumps({"step": "ingest"}))
    db.add(run)
    db.commit()
    db.refresh(run)
    try:
        from app.services.ingestion.reddit import ingest_reddit_signals

        res = ingest_reddit_signals(db).to_dict()
        run.status = PipelineStatus.COMPLETED
        run.completed_at = datetime.now(timezone.utc)
        run.meta_data = json.dumps({"step": "ingest", "result": res})
        db.commit()
        clear_geo_cache()
        return {"run_id": str(run.id), "status": "completed", "result": res}
    except Exception as exc:
        run.status = PipelineStatus.FAILED
        run.completed_at = datetime.now(timezone.utc)
        run.error_message = str(exc)
        db.commit()
        raise HTTPException(status_code=500, detail=str(exc))


@pipeline_router.post("/cluster", dependencies=[Depends(_verify_pipeline_secret)])
async def trigger_cluster(db: Session = Depends(get_db)):
    clear_geo_cache()
    run = PipelineRun(status=PipelineStatus.RUNNING, meta_data=json.dumps({"step": "cluster"}))
    db.add(run)
    db.commit()
    db.refresh(run)
    try:
        from app.services.clustering import cluster_and_export

        res = cluster_and_export(db)
        run.status = PipelineStatus.COMPLETED
        run.completed_at = datetime.now(timezone.utc)
        run.meta_data = json.dumps({"step": "cluster", "result": res})
        db.commit()
        clear_geo_cache()
        return {"run_id": str(run.id), "status": "completed", "result": res}
    except Exception as exc:
        run.status = PipelineStatus.FAILED
        run.completed_at = datetime.now(timezone.utc)
        run.error_message = str(exc)
        db.commit()
        raise HTTPException(status_code=500, detail=str(exc))


@pipeline_router.post("/sov", dependencies=[Depends(_verify_pipeline_secret)])
async def trigger_sov(db: Session = Depends(get_db)):
    clear_geo_cache()
    run = PipelineRun(status=PipelineStatus.RUNNING, meta_data=json.dumps({"step": "sov"}))
    db.add(run)
    db.commit()
    db.refresh(run)
    try:
        from app.services.sov import run_sov_benchmark

        res = run_sov_benchmark(db, run_id=run.id, append_csv=True)
        run.status = PipelineStatus.COMPLETED if not res.get("errors") else PipelineStatus.PARTIAL
        run.completed_at = datetime.now(timezone.utc)
        run.meta_data = json.dumps({"step": "sov", "result": res})
        db.commit()
        clear_geo_cache()
        return {"run_id": str(run.id), "status": run.status.value, "result": res}
    except Exception as exc:
        run.status = PipelineStatus.FAILED
        run.completed_at = datetime.now(timezone.utc)
        run.error_message = str(exc)
        db.commit()
        raise HTTPException(status_code=500, detail=str(exc))


@pipeline_router.post("/content", dependencies=[Depends(_verify_pipeline_secret)])
async def trigger_content(db: Session = Depends(get_db)):
    clear_geo_cache()
    run = PipelineRun(status=PipelineStatus.RUNNING, meta_data=json.dumps({"step": "content"}))
    db.add(run)
    db.commit()
    db.refresh(run)
    try:
        from app.services.content import generate_top_content_drafts

        res = generate_top_content_drafts(db)
        run.status = PipelineStatus.COMPLETED
        run.completed_at = datetime.now(timezone.utc)
        run.meta_data = json.dumps({"step": "content", "result": res})
        db.commit()
        clear_geo_cache()
        return {"run_id": str(run.id), "status": "completed", "result": res}
    except Exception as exc:
        run.status = PipelineStatus.FAILED
        run.completed_at = datetime.now(timezone.utc)
        run.error_message = str(exc)
        db.commit()
        raise HTTPException(status_code=500, detail=str(exc))


@pipeline_router.post("/run-all", dependencies=[Depends(_verify_pipeline_secret)])
async def trigger_run_all(db: Session = Depends(get_db)):
    clear_geo_cache()
    run = PipelineRun(status=PipelineStatus.RUNNING, meta_data=json.dumps({"step": "all"}))
    db.add(run)
    db.commit()
    db.refresh(run)
    summary: Dict[str, Any] = {}
    try:
        from app.services.clustering import cluster_and_export
        from app.services.content import generate_top_content_drafts
        from app.services.ingestion.reddit import ingest_reddit_signals
        from app.services.sov import run_sov_benchmark

        summary["ingest"] = ingest_reddit_signals(db).to_dict()
        summary["cluster"] = cluster_and_export(db)
        summary["sov"] = run_sov_benchmark(db, run_id=run.id, append_csv=True)
        summary["content"] = generate_top_content_drafts(db)
        run.status = PipelineStatus.COMPLETED
        run.completed_at = datetime.now(timezone.utc)
        run.meta_data = json.dumps({"step": "all", "summary": summary}, ensure_ascii=False)
        db.commit()
        clear_geo_cache()
        return {"run_id": str(run.id), "status": "completed", "summary": summary}
    except Exception as exc:
        run.status = PipelineStatus.FAILED
        run.completed_at = datetime.now(timezone.utc)
        run.error_message = str(exc)
        run.meta_data = json.dumps({"step": "all", "partial_summary": summary}, ensure_ascii=False)
        db.commit()
        raise HTTPException(status_code=500, detail=str(exc))

