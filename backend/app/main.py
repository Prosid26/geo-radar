import asyncio
import os
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from sqlalchemy.exc import SQLAlchemyError

from app.api import api_router
from app.api.routes.geo_radar import warm_geo_cache_sync
from app.core.config import settings
from app.core.exceptions import (
    AppException,
    app_exception_handler,
    generic_exception_handler,
    sqlalchemy_exception_handler,
    validation_exception_handler,
)
from app.core.logging import get_logger, setup_logging


logger = get_logger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    setup_logging()
    logger.info(
        "Starting GEO Radar API",
        extra={
            "environment": settings.environment,
            "db_dialect": "sqlite" if settings.is_sqlite else "postgresql",
            "gemini_configured": settings.has_real_gemini_key,
            "reddit_oauth_configured": settings.has_real_reddit_oauth,
        },
    )
    warmup_task = None
    if settings.is_postgres and not os.environ.get("PYTEST_CURRENT_TEST"):
        warmup_task = asyncio.create_task(asyncio.to_thread(warm_geo_cache_sync))
    try:
        yield
    finally:
        if warmup_task is not None and not warmup_task.done():
            warmup_task.cancel()
        logger.info("Shutting down GEO Radar API")


app = FastAPI(
    title="GEO Radar API",
    description="Generative Engine Optimization Visibility Intelligence Platform",
    version="1.0.0",
    lifespan=lifespan,
)

# GZip compression for JSON responses >= 500 bytes
app.add_middleware(GZipMiddleware, minimum_size=500)

# CORS (supports comma-separated FRONTEND_ORIGIN list)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Exception handlers
app.add_exception_handler(AppException, app_exception_handler)
app.add_exception_handler(RequestValidationError, validation_exception_handler)
app.add_exception_handler(SQLAlchemyError, sqlalchemy_exception_handler)
app.add_exception_handler(Exception, generic_exception_handler)

# API routes
app.include_router(api_router, prefix="/api")


@app.get("/")
async def root():
    return {"message": "GEO Radar API", "version": "1.0.0", "docs": "/docs"}
