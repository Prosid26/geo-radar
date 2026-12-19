from sqlalchemy import Column, Integer, String, DateTime, Text, ForeignKey, Index, Uuid
from sqlalchemy.sql import func
import uuid
from app.core.database import Base


class ComplianceCheck(Base):
    __tablename__ = "compliance_checks"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    content_draft_id = Column(Uuid(as_uuid=True), ForeignKey("content_drafts.id", ondelete="CASCADE"), nullable=False)
    check_type = Column(String(50), nullable=False)  # medical_claims, prohibited_terms, etc.
    passed = Column(String(10), nullable=False)  # "true"/"false"
    violations = Column(Text, nullable=True)  # JSON array of violation details
    severity = Column(String(20), nullable=True)  # low, medium, high, critical
    details = Column(Text, nullable=True)  # JSON string for additional info
    checked_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    __table_args__ = (
        Index("ix_compliance_check_draft_id", "content_draft_id"),
        Index("ix_compliance_check_type", "check_type"),
        Index("ix_compliance_check_passed", "passed"),
    )

    def __repr__(self):
        return f"<ComplianceCheck(id={self.id}, draft_id={self.content_draft_id}, passed={self.passed})>"