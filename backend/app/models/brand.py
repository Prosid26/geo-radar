from sqlalchemy import Column, Integer, String, DateTime, Text, Index, Uuid
from sqlalchemy.sql import func
import uuid
from app.core.database import Base


class Brand(Base):
    __tablename__ = "brands"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String(100), nullable=False, unique=True)
    display_name = Column(String(100), nullable=True)
    domain = Column(String(200), nullable=True)  # e.g., "discoverpilgrim.com"
    is_target = Column(String(10), default="false", nullable=False)  # "true"/"false"
    is_competitor = Column(String(10), default="false", nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)
    meta_data = Column(Text, nullable=True)

    __table_args__ = (
        Index("ix_brand_name", "name"),
        Index("ix_brand_is_target", "is_target"),
        Index("ix_brand_is_competitor", "is_competitor"),
    )

    def __repr__(self):
        return f"<Brand(id={self.id}, name={self.name}, target={self.is_target})>"