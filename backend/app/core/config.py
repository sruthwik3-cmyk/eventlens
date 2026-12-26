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

    # JWT / Auth
    SECRET_KEY: str = "eventlens-dev-secret-min32-replace-in-prod-2027xyzABC"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440
    ADMIN_INVITE_CODE: str = "EVENTLENS-ADMIN-2027"

    # ── Database ──────────────────────────────────────────────────────────
    # Set to PostgreSQL connection string to use Supabase/PostgreSQL.
    # Format: postgresql://user:password@host:port/dbname
    # Leave as sqlite for local development without Supabase.
    DATABASE_URL: str = "sqlite:///./eventlens.db"

    # ── Supabase ──────────────────────────────────────────────────────────
    # Get these from: Supabase Dashboard → Project Settings → API
    SUPABASE_URL: str = ""           # https://xxxx.supabase.co
    SUPABASE_ANON_KEY: str = ""      # public anon key (safe for frontend)
    SUPABASE_SERVICE_ROLE_KEY: str = ""  # secret service role key (backend only!)
    SUPABASE_STORAGE_BUCKET: str = "eventlens-photos"

    # ── Local Storage (fallback when Supabase Storage not configured) ──────
    STORAGE_DIR: str = "./storage"
    MAX_UPLOAD_SIZE_MB: int = 25
    SELFIE_RETENTION_SECONDS: int = 0

    # ── Google Drive OAuth ────────────────────────────────────────────────
    GOOGLE_CLIENT_ID: str = ""
    GOOGLE_CLIENT_SECRET: str = ""
    GOOGLE_REDIRECT_URI: str = "http://localhost:8000/api/google-drive/callback"

    # ── Face Recognition & DMML ───────────────────────────────────────────
    FACE_MODEL_BACKEND: str = "auto"   # auto | insightface | opencv
    KNN_DEFAULT_K: int = 20
    # Calibrated for OpenCV SFace (official OpenCV Zoo cosine threshold: 0.363)
    COSINE_MATCH_THRESHOLD: float = 0.38
    MIN_FACE_SIZE_PX: int = 40

    # ── Rate Limiting & Resource Optimization (8GB RAM friendly) ────────────
    RATE_LIMIT_PER_MINUTE: int = 120
    FRONTEND_DIST_DIR: str = ""
    MAX_CONCURRENT_FACE_JOBS: int = 1

    # ── Computed properties ───────────────────────────────────────────────
    @property
    def cors_origins_list(self) -> List[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def storage_path(self) -> Path:
        """Local storage path — used when Supabase Storage is not configured."""
        p = Path(self.STORAGE_DIR)
        for sub in ("uploads", "thumbnails", "temp", "qr", "covers"):
            (p / sub).mkdir(parents=True, exist_ok=True)
        return p

    @property
    def google_drive_configured(self) -> bool:
        return bool(self.GOOGLE_CLIENT_ID and self.GOOGLE_CLIENT_SECRET)

    @property
    def supabase_configured(self) -> bool:
        """True when all three Supabase credentials are present."""
        return bool(self.SUPABASE_URL and self.SUPABASE_ANON_KEY and self.SUPABASE_SERVICE_ROLE_KEY)

    @property
    def use_postgres(self) -> bool:
        """True when DATABASE_URL points at PostgreSQL (Supabase or other)."""
        url = self.DATABASE_URL.lower()
        return url.startswith("postgresql") or url.startswith("postgres")


@lru_cache()
def get_settings() -> Settings:
    return Settings()
