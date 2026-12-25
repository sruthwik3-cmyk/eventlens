from functools import lru_cache
from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "EventLens"
    ENVIRONMENT: str = "development"
    FRONTEND_BASE_URL: str = "http://localhost:5173"
    BACKEND_BASE_URL: str = "http://localhost:8000"
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000"

    SECRET_KEY: str = "eventlens-dev-secret-change-in-production-min-32-chars-2027"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440
    ADMIN_INVITE_CODE: str = "EVENTLENS-ADMIN-2027"

    DATABASE_URL: str = "sqlite:///./eventlens.db"

    SUPABASE_URL: str = ""
    SUPABASE_ANON_KEY: str = ""
    SUPABASE_SERVICE_ROLE_KEY: str = ""
    SUPABASE_STORAGE_BUCKET: str = "eventlens-photos"

    STORAGE_DIR: str = "./storage"
    MAX_UPLOAD_SIZE_MB: int = 25
    SELFIE_RETENTION_SECONDS: int = 0

    GOOGLE_CLIENT_ID: str = ""
    GOOGLE_CLIENT_SECRET: str = ""
    GOOGLE_REDIRECT_URI: str = "http://localhost:8000/api/google-drive/callback"

    FACE_MODEL_BACKEND: str = "auto"  # auto | insightface | opencv
    KNN_DEFAULT_K: int = 20
    COSINE_MATCH_THRESHOLD: float = 0.55
    MIN_FACE_SIZE_PX: int = 40

    RATE_LIMIT_PER_MINUTE: int = 120

    @property
    def cors_origins_list(self) -> List[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def storage_path(self) -> Path:
        p = Path(self.STORAGE_DIR)
        p.mkdir(parents=True, exist_ok=True)
        (p / "uploads").mkdir(parents=True, exist_ok=True)
        (p / "thumbnails").mkdir(parents=True, exist_ok=True)
        (p / "temp").mkdir(parents=True, exist_ok=True)
        (p / "qr").mkdir(parents=True, exist_ok=True)
        (p / "covers").mkdir(parents=True, exist_ok=True)
        return p

    @property
    def google_drive_configured(self) -> bool:
        return bool(self.GOOGLE_CLIENT_ID and self.GOOGLE_CLIENT_SECRET)


@lru_cache()
def get_settings() -> Settings:
    return Settings()
