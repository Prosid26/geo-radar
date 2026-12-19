from pydantic import BaseModel
from datetime import datetime
from typing import Optional
from uuid import UUID


class CitationResponse(BaseModel):
    id: UUID
    answer_id: UUID
    url: str
    normalized_url: str
    title: Optional[str] = None
    domain: Optional[str] = None
    position: Optional[int] = None
    created_at: datetime

    model_config = {"from_attributes": True}