from sqlalchemy import Column, Integer, String, DateTime, Text, Enum as SQLEnum, Uuid
from sqlalchemy.sql import func
import uuid
import enum
from app.core.database import Base


class PipelineStatus(str, enum.Enum):
    PENDING = "pending"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"
    PARTIAL = "partial"


class PipelineRun(Base):
    __tablename__ = "pipeline_runs"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    status = Column(SQLEnum(PipelineStatus), default=PipelineStatus.PENDING, nullable=False)
    started_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    completed_at = Column(DateTime(timezone=True), nullable=True)
    error_message = Column(Text, nullable=True)
    meta_data = Column(Text, nullable=True)  # JSON string for additional data

    def __repr__(self):
        return f"<PipelineRun(id={self.id}, status={self.status})>"