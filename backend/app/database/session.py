"""
Database session — supports both SQLite (local dev) and PostgreSQL (Supabase production).

Switch by setting DATABASE_URL in .env:
  SQLite:     DATABASE_URL=sqlite:///./eventlens.db
  PostgreSQL: DATABASE_URL=postgresql://postgres.[ref]:[password]@[host]:5432/postgres
"""
import logging
from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import sessionmaker, DeclarativeBase
from app.core.config import get_settings

logger = logging.getLogger(__name__)
settings = get_settings()

# ── Build engine ──────────────────────────────────────────────────────────────
connect_args = {}
engine_kwargs: dict = {
    "pool_pre_ping": True,
    "future": True,
}

if settings.DATABASE_URL.startswith("sqlite"):
    connect_args = {"check_same_thread": False}
    engine_kwargs["connect_args"] = connect_args
    logger.info("Database: SQLite (local development)")
elif settings.DATABASE_URL.startswith("postgresql") or settings.DATABASE_URL.startswith("postgres"):
    # PostgreSQL / Supabase — connection pool tuned for web service
    engine_kwargs.update({
        "pool_size": 5,
        "max_overflow": 10,
        "pool_timeout": 30,
        "pool_recycle": 1800,
    })
    logger.info("Database: PostgreSQL / Supabase")

engine = create_engine(settings.DATABASE_URL, **engine_kwargs)

# ── SQLite specific pragmas ───────────────────────────────────────────────────
if settings.DATABASE_URL.startswith("sqlite"):
    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.close()

SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine,
    future=True,
)


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _apply_sqlite_migrations():
    """Idempotently add new columns to existing local SQLite databases."""
    if not settings.DATABASE_URL.startswith("sqlite"):
        return
    migrations = [
        ("events",      "expires_at",               "DATETIME"),
        ("events",      "allow_downloads",          "BOOLEAN DEFAULT 1"),
        ("events",      "allowed_email_domain",     "VARCHAR(128)"),
        ("events",      "max_searches_per_ip",      "INTEGER DEFAULT 40"),
        ("events",      "retention_days",           "INTEGER DEFAULT 30"),
        ("events",      "biometric_retention_days", "INTEGER DEFAULT 30"),
        ("profiles",    "is_platform_admin",        "BOOLEAN DEFAULT 0"),
        ("photographs", "perceptual_hash",          "VARCHAR(32)"),
        ("photographs", "is_near_duplicate",        "BOOLEAN DEFAULT 0"),
        ("photographs", "duplicate_of_photo_id",    "VARCHAR(36)"),
        ("photographs", "quality_warnings",         "JSON"),
    ]
    with engine.begin() as conn:
        for table, col, col_type in migrations:
            existing = {
                row[1]
                for row in conn.exec_driver_sql(f"PRAGMA table_info({table})").fetchall()
            }
            if col not in existing:
                conn.exec_driver_sql(f"ALTER TABLE {table} ADD COLUMN {col} {col_type}")
                logger.debug("SQLite migration: added %s.%s", table, col)


def _apply_postgres_indexes():
    """
    Ensure performance indexes exist in PostgreSQL that may not be in the
    base SQLAlchemy metadata (safe to run repeatedly — uses IF NOT EXISTS).
    """
    if not (settings.DATABASE_URL.startswith("postgresql") or
            settings.DATABASE_URL.startswith("postgres")):
        return
    indexes = [
        "ALTER TABLE events ADD COLUMN IF NOT EXISTS biometric_retention_days INTEGER NOT NULL DEFAULT 30",
        "ALTER TABLE profiles ADD COLUMN IF NOT EXISTS is_platform_admin BOOLEAN NOT NULL DEFAULT FALSE",
        "CREATE INDEX IF NOT EXISTS idx_facial_embeddings_event ON facial_embeddings(event_id)",
        "CREATE INDEX IF NOT EXISTS idx_photographs_event_status ON photographs(event_id, processing_status)",
        "CREATE INDEX IF NOT EXISTS idx_detected_faces_event ON detected_faces(event_id)",
        "CREATE INDEX IF NOT EXISTS idx_face_searches_event ON face_searches(event_id)",
        "CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON audit_logs(actor_id)",
        "CREATE INDEX IF NOT EXISTS idx_profiles_email ON profiles(email)",
        "CREATE INDEX IF NOT EXISTS idx_event_tokens_token ON event_access_tokens(token)",
        "CREATE INDEX IF NOT EXISTS idx_events_code ON events(event_code)",
        "CREATE INDEX IF NOT EXISTS idx_events_created_by ON events(created_by)",
    ]
    try:
        with engine.begin() as conn:
            for idx_sql in indexes:
                conn.execute(text(idx_sql))
        logger.info("PostgreSQL: performance indexes verified.")
    except Exception as exc:
        logger.warning("Could not apply PostgreSQL indexes: %s", exc)


def test_connection() -> dict:
    """Test the database connection and return a status dict."""
    try:
        with engine.connect() as conn:
            result = conn.execute(text("SELECT 1")).fetchone()
            dialect = engine.dialect.name
            is_pg = dialect == "postgresql"
            version = ""
            if is_pg:
                v = conn.execute(text("SELECT version()")).fetchone()
                version = v[0].split(" ")[1] if v else ""
        return {
            "status": "ok",
            "dialect": dialect,
            "hosted": "supabase" if (is_pg and settings.supabase_configured) else ("local" if not is_pg else "postgresql"),
            "version": version,
        }
    except Exception as exc:
        return {"status": "error", "detail": str(exc)}


def init_db():
    """Create all tables and apply migrations/indexes."""
    from app.models import entities  # noqa: F401 — registers all models
    Base.metadata.create_all(bind=engine)
    _apply_sqlite_migrations()
    _apply_postgres_indexes()
    logger.info("Database initialized. Dialect: %s", engine.dialect.name)
