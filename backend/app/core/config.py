from typing import Optional
from urllib.parse import quote, unquote
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


_PLACEHOLDER_MARKERS = ("your_", "changeme", "replace_me", "placeholder")


def _normalize_postgres_url(url: str) -> str:
    """Ensure scheme uses psycopg3 and safely percent-encode special chars in password."""
    url = url.strip()
    if url.startswith("sqlite+aiosqlite://"):
        return "sqlite://" + url[len("sqlite+aiosqlite://"):]
    if url.startswith("postgres://"):
        url = "postgresql+psycopg://" + url[len("postgres://"):]
    elif url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://"):]

    if "://" in url and url.startswith("postgresql"):
        scheme, rest = url.split("://", 1)
        # Split authority from path/query
        if "/" in rest:
            authority, path_part = rest.split("/", 1)
            path_suffix = "/" + path_part
        else:
            authority, path_suffix = rest, ""
        # Use rsplit on '@' so unescaped '@' inside the password stays in userinfo
        if "@" in authority:
            userinfo, hostport = authority.rsplit("@", 1)
            if ":" in userinfo:
                user, password = userinfo.split(":", 1)
                # Strip accidental Supabase template brackets `[password]` if both ends are bracketed
                if len(password) >= 2 and password.startswith("[") and password.endswith("]"):
                    password = password[1:-1]
                encoded_pw = quote(unquote(password), safe="")
                encoded_user = quote(unquote(user), safe="._-")
                return f"{scheme}://{encoded_user}:{encoded_pw}@{hostport}{path_suffix}"
    return url


def _is_real_secret(value: Optional[str]) -> bool:
    if not value:
        return False
    stripped = value.strip()
    if not stripped:
        return False
    lowered = stripped.lower()
    return not any(lowered.startswith(m) for m in _PLACEHOLDER_MARKERS)


class Settings(BaseSettings):
    # Database
    database_url: str = Field(..., validation_alias="DATABASE_URL")

    # Google Gemini API (optional at boot so health/seed/tests can run without live LLM calls)
    gemini_api_key: Optional[str] = Field(default=None, validation_alias="GEMINI_API_KEY")

    # Optional additional LLM provider keys
    openrouter_api_key: Optional[str] = Field(default=None, validation_alias="OPENROUTER_API_KEY")
    groq_api_key: Optional[str] = Field(default=None, validation_alias="GROQ_API_KEY")

    # Optional secret header (X-Pipeline-Secret) for protecting pipeline trigger endpoints
    pipeline_secret: Optional[str] = Field(default=None, validation_alias="PIPELINE_SECRET")

    # Reddit API (OAuth optional; public .json fallback used when omitted/placeholder)
    reddit_client_id: Optional[str] = Field(default=None, validation_alias="REDDIT_CLIENT_ID")
    reddit_client_secret: Optional[str] = Field(default=None, validation_alias="REDDIT_CLIENT_SECRET")
    reddit_user_agent: str = Field(
        default="geo-radar/1.0 (Pilgrim Haircare Research; respectful rate-limited access)",
        validation_alias="REDDIT_USER_AGENT",
    )

    # Frontend
    frontend_origin: str = Field(default="http://localhost:3000", validation_alias="FRONTEND_ORIGIN")

    # Application
    environment: str = Field(default="development", validation_alias="ENVIRONMENT")
    log_level: str = Field(default="INFO", validation_alias="LOG_LEVEL")

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    @property
    def sync_database_url(self) -> str:
        """Normalize DATABASE_URL for the synchronous SQLAlchemy engine."""
        return _normalize_postgres_url(self.database_url)

    @property
    def is_sqlite(self) -> bool:
        return self.sync_database_url.startswith("sqlite:")

    @property
    def is_postgres(self) -> bool:
        return self.sync_database_url.startswith("postgresql")

    @property
    def cors_origins(self) -> list[str]:
        """Parse comma-separated FRONTEND_ORIGIN values into a clean origin list."""
        origins = [o.strip().rstrip("/") for o in (self.frontend_origin or "").split(",") if o.strip()]
        return origins or ["http://localhost:3000"]

    @property
    def has_real_gemini_key(self) -> bool:
        return _is_real_secret(self.gemini_api_key)

    @property
    def has_real_openrouter_key(self) -> bool:
        return _is_real_secret(self.openrouter_api_key)

    @property
    def has_real_reddit_oauth(self) -> bool:
        return _is_real_secret(self.reddit_client_id) and _is_real_secret(self.reddit_client_secret)


settings = Settings()
