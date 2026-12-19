from sqlalchemy import Column, Integer, String, DateTime, Text, Index, ForeignKey, Uuid
from sqlalchemy.sql import func
from sqlalchemy.orm import relationship
import uuid
from app.core.database import Base


class QuestionCluster(Base):
    __tablename__ = "question_clusters"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    canonical_question = Column(Text, nullable=False)
    cluster_label = Column(String(200), nullable=True)
    frequency = Column(Integer, default=0, nullable=False)
    recency_score = Column(Integer, default=0, nullable=False)
    member_count = Column(Integer, default=0, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)
    meta_data = Column(Text, nullable=True)

    members = relationship("ClusterMember", back_populates="cluster", cascade="all, delete-orphan")

    __table_args__ = (
        Index("ix_question_cluster_frequency", "frequency"),
        Index("ix_question_cluster_recency", "recency_score"),
    )

    def __repr__(self):
        return f"<QuestionCluster(id={self.id}, question={self.canonical_question[:50]}...)>"