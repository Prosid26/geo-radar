from sqlalchemy import Column, Integer, String, DateTime, Text, UniqueConstraint, Index, Uuid
from sqlalchemy.sql import func
import uuid
from app.core.database import Base


class SourcePost(Base):
    __tablename__ = "source_posts"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    source = Column(String(50), nullable=False)  # e.g., "reddit"
    external_post_id = Column(String(100), nullable=False)
    title = Column(Text, nullable=True)
    content = Column(Text, nullable=True)
    author = Column(String(100), nullable=True)
    subreddit = Column(String(100), nullable=True)
    url = Column(Text, nullable=False)
    posted_at = Column(DateTime(timezone=True), nullable=False)
    ingested_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    meta_data = Column(Text, nullable=True)  # JSON string for additional data

    __table_args__ = (
        UniqueConstraint("source", "external_post_id", name="uq_source_post_source_external_id"),
        Index("ix_source_post_posted_at", "posted_at"),
        Index("ix_source_post_subreddit", "subreddit"),
    )

    def __repr__(self):
        return f"<SourcePost(id={self.id}, source={self.source}, external_id={self.external_post_id})>"