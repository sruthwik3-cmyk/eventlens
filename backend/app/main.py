import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.core.config import get_settings
from app.core.security import get_user_from_raw_token, is_organizer_role
from app.database.session import init_db, test_connection, SessionLocal
from app.models.entities import Event, ProcessingJob, utcnow
from app.dmml.feature_extraction import get_face_pipeline
from app.services.ws_manager import ws_manager
from app.api import auth, events, photos, qr, search, dmml, google_drive

# Suppress benign OpenCV graph-engine WARN
os.environ.setdefault("OPENCV_LOG_LEVEL", "ERROR")

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)
settings = get_settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Warn about missing production configuration but don't crash —
    # app runs in degraded mode (SQLite + local storage) until env vars are set.
    if settings.ENVIRONMENT.lower() == "production":
        if not settings.use_postgres:
            logger.warning("PRODUCTION WARNING: DATABASE_URL is not set to PostgreSQL. Using SQLite (ephemeral on Railway — data will not persist across deploys). Set DATABASE_URL to a Supabase/PostgreSQL connection string.")
        if not settings.supabase_configured:
            logger.warning("PRODUCTION WARNING: Supabase not configured. Photo uploads will use local filesystem storage (ephemeral). Set SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY.")
        if settings.has_insecure_default_secret:
            logger.warning("PRODUCTION WARNING: SECRET_KEY is using the insecure default. Set SECRET_KEY to a random 32+ character string.")

    # 1. Database
    init_db()
    db_status = test_connection()
    logger.info(
        "Database: %s | hosted: %s | status: %s",
        db_status.get("dialect"), db_status.get("hosted"), db_status.get("status"),
    )

    # 1b. Recover any processing jobs orphaned by a previous server restart
    try:
        _db = SessionLocal()
        stale = _db.query(ProcessingJob).filter(ProcessingJob.status.in_(["queued", "running"])).all()
        if stale:
            for j in stale:
                j.status = "failed"
                j.message = "Interrupted by server restart — use Retry / Process Pending."
                j.updated_at = utcnow()
            _db.commit()
            logger.info("Marked %d interrupted processing job(s) as failed.", len(stale))
        _db.close()
    except Exception as exc:
        logger.warning("Could not recover stale processing jobs: %s", exc)

    # 2. Supabase Storage bucket (only when configured)
    if settings.supabase_configured:
        from app.services.supabase_service import ensure_storage_bucket
        ok = ensure_storage_bucket()
        logger.info("Supabase Storage bucket ready: %s", ok)
    else:
        logger.info("Supabase not configured — using local filesystem storage.")

    # 3. Face recognition pipeline warm-up
    pipeline = get_face_pipeline()
    logger.info("Face pipeline: %s (%s)", pipeline.backend, pipeline.model_name)

    # 4. Ensure local storage dirs exist (fallback / local dev)
    settings.storage_path

    yield


app = FastAPI(
    title="EventLens API",
    description=(
        "AI-Powered Event Photo Gallery with Face Recognition and DMML "
        "(KNN, Cosine Similarity, K-Means, Evaluation). "
        "Supports SQLite (local) and PostgreSQL/Supabase (production)."
    ),
    version="2.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# API Routes
app.include_router(auth.router,         prefix="/api")
app.include_router(events.router,       prefix="/api")
app.include_router(photos.router,       prefix="/api")
app.include_router(qr.router,           prefix="/api")
app.include_router(search.router,       prefix="/api")
app.include_router(dmml.router,         prefix="/api")
app.include_router(google_drive.router, prefix="/api")


def _get_memory_mb() -> float | None:
    """Return current process RSS memory in MB."""
    try:
        import psutil  # type: ignore
        return round(psutil.Process(os.getpid()).memory_info().rss / (1024 * 1024), 1)
    except Exception:
        pass
    try:
        with open("/proc/self/statm", "r", encoding="utf-8") as f:
            pages = int(f.read().split()[1])
        return round((pages * os.sysconf("SC_PAGE_SIZE")) / (1024 * 1024), 1)
    except Exception:
        return None


@app.get("/api/health")
def health_check():
    db_status = test_connection()
    model_info = get_face_pipeline().get_model_info()
    rss_mb = _get_memory_mb()
    return {
        "status": "ok",
        "app": settings.APP_NAME,
        "version": "2.0.0",
        "environment": settings.ENVIRONMENT,
        # Database
        "database_dialect": db_status.get("dialect", "unknown"),
        "database_hosted": db_status.get("hosted", "local"),
        "database_status": db_status.get("status", "unknown"),
        # Integrations
        "supabase_configured": settings.supabase_configured,
        "supabase_storage_bucket": settings.SUPABASE_STORAGE_BUCKET if settings.supabase_configured else None,
        "google_drive_configured": settings.google_drive_configured,
        # Face model & memory
        "face_model": model_info,
        "memory_rss_mb": rss_mb,
        "memory_limit_note": "512 MB permanent free tier target" if rss_mb is not None else None,
    }


@app.websocket("/ws/admin")
async def ws_admin(websocket: WebSocket, token: str | None = Query(default=None)):
    db = SessionLocal()
    try:
        user = get_user_from_raw_token(token, db)
        if not user or not is_organizer_role(user.role):
            await websocket.close(code=4401)
            return
        user_id = user.id
    finally:
        db.close()

    await ws_manager.connect_admin(user_id, websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        ws_manager.disconnect_admin(user_id, websocket)


@app.websocket("/ws/events/{event_id}")
async def ws_event(websocket: WebSocket, event_id: str, token: str | None = Query(default=None)):
    db = SessionLocal()
    try:
        user = get_user_from_raw_token(token, db)
        if not user or not is_organizer_role(user.role):
            await websocket.close(code=4401)
            return
        event = db.query(Event).filter(Event.id == event_id, Event.created_by == user.id).first()
        if not event:
            await websocket.close(code=4403)
            return
    finally:
        db.close()

    await ws_manager.connect_event(event_id, websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        ws_manager.disconnect_event(event_id, websocket)


# ── Single-Deployment React SPA Serving ───────────────────────────────────
def _resolve_frontend_dist() -> Path | None:
    candidates = []
    if settings.FRONTEND_DIST_DIR:
        candidates.append(Path(settings.FRONTEND_DIST_DIR))
    # backend_dir = /app (Docker) or .../backend (local); repo_dir = project root
    main_file = Path(__file__).resolve()
    backend_dir = main_file.parents[1]
    repo_dir = main_file.parents[2]
    candidates.extend([
        backend_dir / "static",
        repo_dir / "frontend" / "dist",
    ])
    for c in candidates:
        if (c / "index.html").is_file():
            return c.resolve()
    return None


_frontend_dist = _resolve_frontend_dist()
if _frontend_dist:
    logger.info("Serving React production bundle from: %s", _frontend_dist)
    _assets_dir = _frontend_dist / "assets"
    if _assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(_assets_dir)), name="frontend-assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    async def serve_spa(full_path: str):
        # Never swallow API or WebSocket paths
        if full_path.startswith("api/") or full_path == "api" or full_path.startswith("ws/"):
            raise HTTPException(status_code=404, detail="API endpoint not found.")

        if full_path:
            target = (_frontend_dist / full_path).resolve()
            if target.is_relative_to(_frontend_dist) and target.is_file():
                return FileResponse(target)

        return FileResponse(
            _frontend_dist / "index.html",
            headers={"Cache-Control": "no-cache, no-store, must-revalidate"},
        )
else:
    logger.info("No built frontend dist found — running in API-only mode.")
