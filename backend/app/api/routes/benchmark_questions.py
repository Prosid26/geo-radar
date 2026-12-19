from typing import List, Optional
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.models.benchmark_question import BenchmarkQuestion
from app.schemas.benchmark_question import BenchmarkQuestionCreate, BenchmarkQuestionResponse

router = APIRouter()


@router.post("", response_model=BenchmarkQuestionResponse, status_code=201)
@router.post("/", response_model=BenchmarkQuestionResponse, status_code=201, include_in_schema=False)
async def create_benchmark_question(
    question_data: BenchmarkQuestionCreate, db: Session = Depends(get_db)
):
    existing = (
        db.query(BenchmarkQuestion)
        .filter(BenchmarkQuestion.question == question_data.question)
        .first()
    )
    if existing:
        raise HTTPException(status_code=409, detail="Benchmark question already exists")

    question = BenchmarkQuestion(
        question=question_data.question,
        category=question_data.category,
        priority=question_data.priority,
        is_active="true" if question_data.is_active else "false",
        meta_data=question_data.metadata,
    )
    db.add(question)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Benchmark question already exists")
    db.refresh(question)
    return question


@router.get("", response_model=List[BenchmarkQuestionResponse])
@router.get("/", response_model=List[BenchmarkQuestionResponse], include_in_schema=False)
async def list_benchmark_questions(
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
    category: Optional[str] = Query(None),
    is_active: Optional[bool] = Query(None),
    db: Session = Depends(get_db),
):
    query = db.query(BenchmarkQuestion).order_by(BenchmarkQuestion.priority.desc(), BenchmarkQuestion.question.asc())
    if category:
        query = query.filter(BenchmarkQuestion.category == category)
    if is_active is not None:
        query = query.filter(BenchmarkQuestion.is_active == ("true" if is_active else "false"))
    return query.offset(skip).limit(limit).all()


@router.get("/{question_id}", response_model=BenchmarkQuestionResponse)
async def get_benchmark_question(question_id: UUID, db: Session = Depends(get_db)):
    question = db.query(BenchmarkQuestion).filter(BenchmarkQuestion.id == question_id).first()
    if not question:
        raise HTTPException(status_code=404, detail="Benchmark question not found")
    return question
