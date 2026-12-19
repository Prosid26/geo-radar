from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker, DeclarativeBase
from sqlalchemy.pool import NullPool
from app.core.config import settings


class Base(DeclarativeBase):
    pass


if settings.is_sqlite:
    engine = create_engine(
        settings.sync_database_url,
        poolclass=NullPool,
        connect_args={"check_same_thread": False},
        echo=settings.environment == "development" and settings.log_level.upper() == "DEBUG",
    )

    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, connection_record):  # pragma: no cover
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()
else:
    # Reuse persistent pooled TLS connections to Supabase instead of opening one per request
    engine = create_engine(
        settings.sync_database_url,
        pool_size=5,
        max_overflow=10,
        pool_pre_ping=True,
        pool_recycle=300,
        echo=settings.environment == "development" and settings.log_level.upper() == "DEBUG",
    )

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
