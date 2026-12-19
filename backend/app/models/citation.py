from sqlalchemy import Column, Integer, String, DateTime, Text, ForeignKey, UniqueConstraint, Index, Uuid
from sqlalchemy.sql import func
from sqlalchemy.orm import relationship
import uuid
from app.core.database import Base


class Citation(Base):
    __tablename__ = "citations"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    answer_id = Column(Uuid(as_uuid=True), ForeignKey("model_answers.id", ondelete="CASCADE"), nullable=False)
    url = Column(Text, nullable=False)
    normalized_url = Column(Text, nullable=False)  # For deduplication
    title = Column(Text, nullable=True)
    domain = Column(String(200), nullable=True)
    position = Column(Integer, nullable=True)  # Position in answer
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    answer = relationship("ModelAnswer", back_populates="citations")

    __table_args__ = (
        UniqueConstraint("answer_id", "normalized_url", name="uq_citation_answer_normalized_url"),
        Index("ix_citation_answer_id", "answer_id"),
        Index("ix_citation_domain", "domain"),
        Index("ix_citation_normalized_url", "normalized_url"),
    )

    def __repr__(self):
        return f"<Citation(id={self.id}, domain={self.domain})>"