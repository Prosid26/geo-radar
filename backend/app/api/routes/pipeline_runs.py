from typing import List, Optional
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import desc
from sqlalchemy.orm import Session
from app.api.routes.geo_radar import _cache_get, _cache_set, clear_geo_cache
from app.core.database import get_db
from app.models.pipeline_run import PipelineRun, PipelineStatus
from app.schemas.pipeline_run import PipelineRunCreate, PipelineRunDetail

router = APIRouter()


@router.post("", response_model=PipelineRunDetail, status_code=201)
@router.post("/", response_model=PipelineRunDetail, status_code=201, include_in_schema=False)
async def create_pipeline_run(run_data: PipelineRunCreate, db: Session = Depends(get_db)):
    run = PipelineRun(
        status=PipelineStatus.PENDING,
        meta_data=run_data.metadata,
    )
    db.add(run)
    db.commit()
    db.refresh(run)
    clear_geo_cache()
    return run


@router.get("", response_model=List[PipelineRunDetail])
@router.get("/", response_model=List[PipelineRunDetail], include_in_schema=False)
async def list_pipeline_runs(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    status: Optional[str] = Query(None),
    fresh: Optional[int] = Query(None),
    db: Session = Depends(get_db),
):
    cache_key = f"pipeline_runs:{skip}:{limit}:{status or 'all'}"
    if fresh != 1:
        cached = _cache_get(cache_key)
        if cached is not None:
            return cached

    query = db.query(PipelineRun).order_by(desc(PipelineRun.started_at))
    if status:
        try:
            status_enum = PipelineStatus(status.lower())
        except ValueError:
            raise HTTPException(status_code=400, detail=f"Invalid pipeline status: {status}")
        query = query.filter(PipelineRun.status == status_enum)

    rows = [PipelineRunDetail.model_validate(r).model_dump(mode="json") for r in query.offset(skip).limit(limit).all()]
    return _cache_set(cache_key, rows)


@router.get("/{run_id}", response_model=PipelineRunDetail)
async def get_pipeline_run(run_id: UUID, db: Session = Depends(get_db)):
    run = db.query(PipelineRun).filter(PipelineRun.id == run_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Pipeline run not found")
    return run
