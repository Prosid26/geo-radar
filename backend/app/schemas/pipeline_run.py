from datetime import datetime
from enum import Enum
from typing import Optional
from uuid import UUID
from pydantic import AliasChoices, BaseModel, ConfigDict, Field, field_validator


class PipelineRunCreate(BaseModel):
    metadata: Optional[str] = Field(
        default=None,
        validation_alias=AliasChoices("metadata", "meta_data"),
    )


class PipelineRunResponse(BaseModel):
    id: UUID
    status: str
    started_at: datetime
    completed_at: Optional[datetime] = None
    error_message: Optional[str] = None

    model_config = ConfigDict(from_attributes=True, populate_by_name=True)

    @field_validator("status", mode="before")
    @classmethod
    def normalize_status(cls, v):
        if isinstance(v, Enum):
            return v.value
        return v


class PipelineRunDetail(PipelineRunResponse):
    metadata: Optional[str] = Field(
        default=None,
        validation_alias=AliasChoices("meta_data", "metadata"),
        serialization_alias="metadata",
    )
