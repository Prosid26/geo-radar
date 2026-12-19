from datetime import datetime
from typing import Optional
from uuid import UUID
from pydantic import AliasChoices, BaseModel, ConfigDict, Field


class ContentDraftCreate(BaseModel):
    cluster_id: Optional[UUID] = None
    draft_type: str  # faq, blog, comparison
    title: str
    content: str
    target_url: Optional[str] = None
    metadata: Optional[str] = Field(
        default=None,
        validation_alias=AliasChoices("metadata", "meta_data"),
    )


class ContentDraftResponse(BaseModel):
    id: UUID
    cluster_id: Optional[UUID] = None
    draft_type: str
    title: str
    content: str
    target_url: Optional[str] = None
    status: str
    compliance_status: str
    metadata: Optional[str] = Field(
        default=None,
        validation_alias=AliasChoices("meta_data", "metadata"),
        serialization_alias="metadata",
    )
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True, populate_by_name=True)
