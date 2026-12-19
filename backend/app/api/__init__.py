from fastapi import APIRouter
from app.api.routes import (
    benchmark_questions_router,
    brands_router,
    content_router,
    health_router,
    opportunities_router,
    overview_router,
    pipeline_router,
    pipeline_runs_router,
    questions_router,
    source_posts_router,
    sov_router,
)

api_router = APIRouter()
api_router.include_router(health_router, tags=["health"])
api_router.include_router(overview_router, tags=["overview"])
api_router.include_router(pipeline_router, prefix="/pipeline", tags=["pipeline"])
api_router.include_router(pipeline_runs_router, prefix="/pipeline-runs", tags=["pipeline-runs"])
api_router.include_router(brands_router, prefix="/brands", tags=["brands"])
api_router.include_router(
    benchmark_questions_router, prefix="/benchmark-questions", tags=["benchmark-questions"]
)
api_router.include_router(source_posts_router, prefix="/source-posts", tags=["source-posts"])
api_router.include_router(questions_router, prefix="/questions", tags=["questions"])
api_router.include_router(sov_router, prefix="/sov", tags=["sov"])
api_router.include_router(opportunities_router, prefix="/opportunities", tags=["opportunities"])
api_router.include_router(content_router, prefix="/content", tags=["content"])
