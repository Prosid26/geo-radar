from pydantic import BaseModel
from datetime import datetime
from typing import Optional
from uuid import UUID


class ModelAnswerResponse(BaseModel):
    id: UUID
    run_id: UUID
    model: str
    benchmark_question_id: UUID
    replicate: int
    answer_text: str
    answer_metadata: Optional[str] = None
    created_at: datetime

    model_config = {"from_attributes": True}