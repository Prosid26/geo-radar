from sqlalchemy import Column, Integer, String, DateTime, Text, ForeignKey, UniqueConstraint, Index, Uuid
from sqlalchemy.sql import func
from sqlalchemy.orm import relationship
import uuid
from app.core.database import Base


class BrandMention(Base):
    __tablename__ = "brand_mentions"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    answer_id = Column(Uuid(as_uuid=True), ForeignKey("model_answers.id", ondelete="CASCADE"), nullable=False)
    brand_id = Column(Uuid(as_uuid=True), ForeignKey("brands.id", ondelete="CASCADE"), nullable=False)
    mention_count = Column(Integer, default=1, nullable=False)
    context_snippet = Column(Text, nullable=True)
    sentiment = Column(String(20), nullable=True)  # positive, negative, neutral
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    answer = relationship("ModelAnswer", back_populates="brand_mentions")

    __table_args__ = (
        UniqueConstraint("answer_id", "brand_id", name="uq_brand_mention_answer_brand"),
        Index("ix_brand_mention_answer_id", "answer_id"),
        Index("ix_brand_mention_brand_id", "brand_id"),
    )

    def __repr__(self):
        return f"<BrandMention(id={self.id}, answer_id={self.answer_id}, brand_id={self.brand_id})>"