from sqlalchemy import Column, Integer, String, DateTime, Text, ForeignKey, Index, Uuid
from sqlalchemy.sql import func
import uuid
from app.core.database import Base


class ContentDraft(Base):
    __tablename__ = "content_drafts"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    cluster_id = Column(Uuid(as_uuid=True), ForeignKey("question_clusters.id", ondelete="SET NULL"), nullable=True)
    draft_type = Column(String(20), nullable=False)  # faq, blog, comparison
    title = Column(Text, nullable=False)
    content = Column(Text, nullable=False)
    target_url = Column(Text, nullable=True)  # Pilgrim product page URL
    status = Column(String(20), default="draft", nullable=False)  # draft, reviewed, published, rejected
    compliance_status = Column(String(20), default="pending", nullable=False)  # pending, passed, failed
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)
    meta_data = Column(Text, nullable=True)

    __table_args__ = (
        Index("ix_content_draft_cluster_id", "cluster_id"),
        Index("ix_content_draft_type", "draft_type"),
        Index("ix_content_draft_status", "status"),
        Index("ix_content_draft_compliance", "compliance_status"),
    )

    def __repr__(self):
        return f"<ContentDraft(id={self.id}, type={self.draft_type}, status={self.status})>"