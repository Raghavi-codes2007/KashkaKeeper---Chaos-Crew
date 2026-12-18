"""Application configuration loaded strictly from environment variables."""

from functools import lru_cache
from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT_ENV_FILE = Path(__file__).resolve().parent.parent / ".env"


class Settings(BaseSettings):
    """Centralized settings for KakshaKeeper."""

    app_name: str = "KakshaKeeper"
    app_env: str = "development"
    app_host: str = "0.0.0.0"
    app_port: int = 8000
    cors_origins: str = "http://localhost:8000,http://127.0.0.1:8000"

    jwt_secret_key: str = "change-me-in-production-env"
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 720
    rate_limit_per_minute: int = 120

    database_url: str = ""
    db_ssl_mode: str = "require"

    supabase_url: str = ""
    supabase_service_role_key: str = ""
    supabase_storage_bucket: str = "maintenance-images"

    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"

    google_maps_api_key: str = ""
    campus_center_lat: float = 12.9716
    campus_center_lng: float = 77.5946
    campus_name: str = "KakshaKeeper Main Campus"

    model_config = SettingsConfigDict(
        env_file=str(ROOT_ENV_FILE),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origin_list(self) -> List[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
