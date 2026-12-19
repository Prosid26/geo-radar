from pydantic import BaseModel
from datetime import datetime
from typing import Optional
from uuid import UUID


class QuestionClusterResponse(BaseModel):
    id: UUID
    canonical_question: str
    cluster_label: Optional[str] = None
    frequency: int
    recency_score: int
    member_count: int
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}