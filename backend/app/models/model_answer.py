from sqlalchemy import Column, Integer, String, DateTime, Text, ForeignKey, UniqueConstraint, Index, Uuid
from sqlalchemy.sql import func
from sqlalchemy.orm import relationship
import uuid
from app.core.database import Base


class ModelAnswer(Base):
    __tablename__ = "model_answers"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    run_id = Column(Uuid(as_uuid=True), ForeignKey("pipeline_runs.id", ondelete="CASCADE"), nullable=False)
    model = Column(String(100), nullable=False)  # e.g., "gemini-1.5-pro", "gpt-4"
    benchmark_question_id = Column(Uuid(as_uuid=True), ForeignKey("benchmark_questions.id", ondelete="CASCADE"), nullable=False)
    replicate = Column(Integer, default=1, nullable=False)  # For multiple runs per question
    answer_text = Column(Text, nullable=False)
    answer_metadata = Column(Text, nullable=True)  # JSON string for tokens, latency, etc.
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    brand_mentions = relationship("BrandMention", back_populates="answer", cascade="all, delete-orphan")
    citations = relationship("Citation", back_populates="answer", cascade="all, delete-orphan")

    __table_args__ = (
        UniqueConstraint("run_id", "model", "benchmark_question_id", "replicate", name="uq_model_answer_run_model_question_replicate"),
        Index("ix_model_answer_run_id", "run_id"),
        Index("ix_model_answer_benchmark_question_id", "benchmark_question_id"),
        Index("ix_model_answer_model", "model"),
    )

    def __repr__(self):
        return f"<ModelAnswer(id={self.id}, model={self.model}, question_id={self.benchmark_question_id})>"