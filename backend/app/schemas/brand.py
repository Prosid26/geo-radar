from datetime import datetime
from typing import Optional
from uuid import UUID
from pydantic import AliasChoices, BaseModel, ConfigDict, Field, field_validator


def _parse_bool_flag(v):
    if isinstance(v, bool):
        return v
    if isinstance(v, str):
        return v.strip().lower() in ("true", "1", "yes")
    return bool(v)


class BrandCreate(BaseModel):
    name: str
    display_name: Optional[str] = None
    domain: Optional[str] = None
    is_target: bool = False
    is_competitor: bool = False
    metadata: Optional[str] = Field(
        default=None,
        validation_alias=AliasChoices("metadata", "meta_data"),
    )


class BrandResponse(BaseModel):
    id: UUID
    name: str
    display_name: Optional[str] = None
    domain: Optional[str] = None
    is_target: bool
    is_competitor: bool
    metadata: Optional[str] = Field(
        default=None,
        validation_alias=AliasChoices("meta_data", "metadata"),
        serialization_alias="metadata",
    )
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True, populate_by_name=True)

    @field_validator("is_target", "is_competitor", mode="before")
    @classmethod
    def normalize_bool(cls, v):
        return _parse_bool_flag(v)
