from typing import List, Optional
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import desc
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.models.pipeline_run import PipelineRun, PipelineStatus
from app.schemas.pipeline_run import PipelineRunCreate, PipelineRunDetail, PipelineRunResponse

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
    return run


@router.get("", response_model=List[PipelineRunResponse])
@router.get("/", response_model=List[PipelineRunResponse], include_in_schema=False)
async def list_pipeline_runs(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    status: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    query = db.query(PipelineRun).order_by(desc(PipelineRun.started_at))
    if status:
        try:
            status_enum = PipelineStatus(status.lower())
        except ValueError:
            raise HTTPException(status_code=400, detail=f"Invalid pipeline status: {status}")
        query = query.filter(PipelineRun.status == status_enum)
    return query.offset(skip).limit(limit).all()


@router.get("/{run_id}", response_model=PipelineRunDetail)
async def get_pipeline_run(run_id: UUID, db: Session = Depends(get_db)):
    run = db.query(PipelineRun).filter(PipelineRun.id == run_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Pipeline run not found")
    return run
