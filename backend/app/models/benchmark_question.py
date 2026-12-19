from sqlalchemy import Column, Integer, String, DateTime, Text, Index, UniqueConstraint, Uuid
from sqlalchemy.sql import func
import uuid
from app.core.database import Base


class BenchmarkQuestion(Base):
    __tablename__ = "benchmark_questions"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    question = Column(Text, nullable=False)
    category = Column(String(100), nullable=True)
    priority = Column(Integer, default=0, nullable=False)  # Higher = more important
    is_active = Column(String(10), default="true", nullable=False)  # "true"/"false" for simplicity
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)
    meta_data = Column(Text, nullable=True)

    __table_args__ = (
        UniqueConstraint("question", name="uq_benchmark_question_question"),
        Index("ix_benchmark_question_category", "category"),
        Index("ix_benchmark_question_priority", "priority"),
    )

    def __repr__(self):
        return f"<BenchmarkQuestion(id={self.id}, question={self.question[:50]}...)>"