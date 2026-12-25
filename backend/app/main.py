import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import get_settings
from app.database.session import init_db
from app.dmml.feature_extraction import get_face_pipeline
from app.services.ws_manager import ws_manager
from app.api import auth, events, photos, qr, search, dmml, google_drive

logging.basicConfig(level=logging.INFO)
settings = get_settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    settings.storage_path  # ensure storage directories exist
    # Warm up face recognition pipeline
    get_face_pipeline()
    yield


app = FastAPI(
    title="EventLens API",
    description="AI-Powered Event Photo Gallery with Face Recognition and DMML (KNN, Cosine Similarity, K-Means, Evaluation).",
    version="1.0.0",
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
app.include_router(auth.router, prefix="/api")
app.include_router(events.router, prefix="/api")
app.include_router(photos.router, prefix="/api")
app.include_router(qr.router, prefix="/api")
app.include_router(search.router, prefix="/api")
app.include_router(dmml.router, prefix="/api")
app.include_router(google_drive.router, prefix="/api")


@app.get("/api/health")
def health_check():
    model = get_face_pipeline().get_model_info()
    return {
        "status": "ok",
        "app": settings.APP_NAME,
        "environment": settings.ENVIRONMENT,
        "database_dialect": "sqlite" if settings.DATABASE_URL.startswith("sqlite") else "postgresql",
        "google_drive_configured": settings.google_drive_configured,
        "face_model": model,
    }


@app.websocket("/ws/admin")
async def ws_admin(websocket: WebSocket):
    await ws_manager.connect_admin(websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        ws_manager.disconnect_admin(websocket)


@app.websocket("/ws/events/{event_id}")
async def ws_event(websocket: WebSocket, event_id: str):
    await ws_manager.connect_event(event_id, websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        ws_manager.disconnect_event(event_id, websocket)
