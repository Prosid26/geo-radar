from datetime import datetime
from typing import Optional
from uuid import UUID
from pydantic import BaseModel, ConfigDict, field_validator


class ComplianceCheckResponse(BaseModel):
    id: UUID
    content_draft_id: UUID
    check_type: str
    passed: bool
    violations: Optional[str] = None
    severity: Optional[str] = None
    details: Optional[str] = None
    checked_at: datetime

    model_config = ConfigDict(from_attributes=True)

    @field_validator("passed", mode="before")
    @classmethod
    def normalize_bool(cls, v):
        if isinstance(v, bool):
            return v
        if isinstance(v, str):
            return v.strip().lower() in ("true", "1", "yes")
        return bool(v)
