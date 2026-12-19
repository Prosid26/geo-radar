from datetime import datetime
from typing import Optional
from uuid import UUID
from pydantic import AliasChoices, BaseModel, ConfigDict, Field, HttpUrl


class SourcePostCreate(BaseModel):
    source: str
    external_post_id: str
    title: Optional[str] = None
    content: Optional[str] = None
    author: Optional[str] = None
    subreddit: Optional[str] = None
    url: HttpUrl
    posted_at: datetime
    metadata: Optional[str] = Field(
        default=None,
        validation_alias=AliasChoices("metadata", "meta_data"),
    )


class SourcePostResponse(BaseModel):
    id: UUID
    source: str
    external_post_id: str
    title: Optional[str] = None
    content: Optional[str] = None
    author: Optional[str] = None
    subreddit: Optional[str] = None
    url: str
    posted_at: datetime
    ingested_at: datetime
    metadata: Optional[str] = Field(
        default=None,
        validation_alias=AliasChoices("meta_data", "metadata"),
        serialization_alias="metadata",
    )

    model_config = ConfigDict(from_attributes=True, populate_by_name=True)
