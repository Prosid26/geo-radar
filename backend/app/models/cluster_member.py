from sqlalchemy import Column, Integer, String, DateTime, Text, ForeignKey, Index, UniqueConstraint, Uuid
from sqlalchemy.sql import func
from sqlalchemy.orm import relationship
import uuid
from app.core.database import Base


class ClusterMember(Base):
    __tablename__ = "cluster_members"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    cluster_id = Column(Uuid(as_uuid=True), ForeignKey("question_clusters.id", ondelete="CASCADE"), nullable=False)
    source_post_id = Column(Uuid(as_uuid=True), ForeignKey("source_posts.id", ondelete="CASCADE"), nullable=False)
    question_text = Column(Text, nullable=False)
    similarity_score = Column(Integer, default=0, nullable=False)  # 0-100
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    cluster = relationship("QuestionCluster", back_populates="members")

    __table_args__ = (
        UniqueConstraint("cluster_id", "source_post_id", name="uq_cluster_member_cluster_post"),
        Index("ix_cluster_member_cluster_id", "cluster_id"),
        Index("ix_cluster_member_source_post_id", "source_post_id"),
    )

    def __repr__(self):
        return f"<ClusterMember(id={self.id}, cluster_id={self.cluster_id})>"