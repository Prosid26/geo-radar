from typing import List, Optional
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import desc
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.models.source_post import SourcePost
from app.schemas.source_post import SourcePostResponse

router = APIRouter()


@router.get("", response_model=List[SourcePostResponse])
@router.get("/", response_model=List[SourcePostResponse], include_in_schema=False)
async def list_source_posts(
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=300),
    source: Optional[str] = Query(None),
    subreddit: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    query = db.query(SourcePost).order_by(desc(SourcePost.posted_at))
    if source:
        query = query.filter(SourcePost.source == source)
    if subreddit:
        query = query.filter(SourcePost.subreddit == subreddit)
    return query.offset(skip).limit(limit).all()


@router.get("/{post_id}", response_model=SourcePostResponse)
async def get_source_post(post_id: UUID, db: Session = Depends(get_db)):
    post = db.query(SourcePost).filter(SourcePost.id == post_id).first()
    if not post:
        raise HTTPException(status_code=404, detail="Source post not found")
    return post

