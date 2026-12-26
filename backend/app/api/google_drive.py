import asyncio
import re
from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode
import httpx
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import require_admin
from app.database.session import get_db
from app.models.entities import (
    Event,
    GoogleDriveConnection,
    GoogleDriveImport,
    Photograph,
    ProcessingJob,
    Profile,
    utcnow,
)
from app.services.storage_service import save_event_photo, compute_sha256
from app.services.processing_service import process_event_photos_job

router = APIRouter(prefix="/google-drive", tags=["Google Drive Integration"])
settings = get_settings()

GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_DRIVE_API = "https://www.googleapis.com/drive/v3"
DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.readonly openid email"


def extract_folder_id(url_or_id: str) -> str:
    match = re.search(r"/folders/([a-zA-Z0-9_-]+)", url_or_id)
    if match:
        return match.group(1)
    return url_or_id.strip()


@router.get("/status")
def drive_status(user: Profile = Depends(require_admin), db: Session = Depends(get_db)):
    conn = db.query(GoogleDriveConnection).filter(
        GoogleDriveConnection.profile_id == user.id,
        GoogleDriveConnection.is_active.is_(True),
    ).first()
    return {
        "oauth_configured": settings.google_drive_configured,
        "connected": bool(conn and conn.access_token),
        "google_email": conn.google_email if conn else None,
        "redirect_uri": settings.GOOGLE_REDIRECT_URI,
        "required_env_vars": ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REDIRECT_URI"],
    }


@router.get("/connect")
def connect_google_drive(user: Profile = Depends(require_admin)):
    if not settings.google_drive_configured:
        raise HTTPException(
            status_code=503,
            detail=(
                "Google Drive OAuth is not configured on this server yet. "
                "Add GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REDIRECT_URI to your .env file. "
                "In the meantime, you can use Direct Upload or ZIP Upload."
            ),
        )
    params = {
        "client_id": settings.GOOGLE_CLIENT_ID,
        "redirect_uri": settings.GOOGLE_REDIRECT_URI,
        "response_type": "code",
        "scope": DRIVE_SCOPE,
        "access_type": "offline",
        "prompt": "consent",
        "state": user.id,
    }
    return {"auth_url": f"{GOOGLE_AUTH_URL}?{urlencode(params)}"}


@router.get("/callback")
async def google_drive_callback(
    code: str = Query(...),
    state: str = Query(...),
    db: Session = Depends(get_db),
):
    if not settings.google_drive_configured:
        raise HTTPException(status_code=503, detail="Google OAuth not configured.")

    async with httpx.AsyncClient(timeout=20.0) as client:
        tok_resp = await client.post(
            GOOGLE_TOKEN_URL,
            data={
                "code": code,
                "client_id": settings.GOOGLE_CLIENT_ID,
                "client_secret": settings.GOOGLE_CLIENT_SECRET,
                "redirect_uri": settings.GOOGLE_REDIRECT_URI,
                "grant_type": "authorization_code",
            },
        )
        if tok_resp.status_code != 200:
            raise HTTPException(status_code=400, detail=f"OAuth token exchange failed: {tok_resp.text}")
        tok_data = tok_resp.json()

        access_token = tok_data["access_token"]
        refresh_token = tok_data.get("refresh_token")
        expires_in = int(tok_data.get("expires_in", 3600))

        email = None
        user_resp = await client.get(
            "https://www.googleapis.com/oauth2/v2/userinfo",
            headers={"Authorization": f"Bearer {access_token}"},
        )
        if user_resp.status_code == 200:
            email = user_resp.json().get("email")

    conn = db.query(GoogleDriveConnection).filter(GoogleDriveConnection.profile_id == state).first()
    if not conn:
        conn = GoogleDriveConnection(profile_id=state)
        db.add(conn)
    conn.access_token = access_token
    if refresh_token:
        conn.refresh_token = refresh_token
    conn.token_expires_at = datetime.now(timezone.utc) + timedelta(seconds=expires_in)
    conn.google_email = email
    conn.scopes = DRIVE_SCOPE
    conn.is_active = True
    conn.updated_at = utcnow()
    db.commit()

    return RedirectResponse(url=f"{settings.FRONTEND_BASE_URL.rstrip('/')}/admin/drive-import?connected=true")


async def _get_valid_access_token(conn: GoogleDriveConnection, db: Session) -> str:
    if conn.token_expires_at and conn.token_expires_at > datetime.now(timezone.utc) + timedelta(minutes=2):
        return conn.access_token or ""
    if not conn.refresh_token or not settings.google_drive_configured:
        raise HTTPException(status_code=401, detail="Google Drive token expired. Please reconnect.")
    async with httpx.AsyncClient(timeout=20.0) as client:
        r = await client.post(
            GOOGLE_TOKEN_URL,
            data={
                "client_id": settings.GOOGLE_CLIENT_ID,
                "client_secret": settings.GOOGLE_CLIENT_SECRET,
                "refresh_token": conn.refresh_token,
                "grant_type": "refresh_token",
            },
        )
        if r.status_code != 200:
            raise HTTPException(status_code=401, detail="Could not refresh Google Drive token. Please reconnect.")
        d = r.json()
        conn.access_token = d["access_token"]
        conn.token_expires_at = datetime.now(timezone.utc) + timedelta(seconds=int(d.get("expires_in", 3600)))
        db.commit()
        return conn.access_token


@router.get("/folders")
async def list_drive_folders(user: Profile = Depends(require_admin), db: Session = Depends(get_db)):
    conn = db.query(GoogleDriveConnection).filter(
        GoogleDriveConnection.profile_id == user.id,
        GoogleDriveConnection.is_active.is_(True),
    ).first()
    if not conn:
        raise HTTPException(status_code=401, detail="Google Drive is not connected.")

    token = await _get_valid_access_token(conn, db)
    async with httpx.AsyncClient(timeout=20.0) as client:
        r = await client.get(
            f"{GOOGLE_DRIVE_API}/files",
            params={
                "q": "mimeType = 'application/vnd.google-apps.folder' and trashed = false",
                "fields": "files(id, name, modifiedTime)",
                "pageSize": 50,
            },
            headers={"Authorization": f"Bearer {token}"},
        )
        if r.status_code != 200:
            raise HTTPException(status_code=r.status_code, detail=f"Google Drive API error: {r.text}")
        return {"folders": r.json().get("files", [])}


@router.post("/import")
async def import_from_drive(
    event_id: str = Query(...),
    folder_url_or_id: str = Query(...),
    user: Profile = Depends(require_admin),
    db: Session = Depends(get_db),
):
    event = db.query(Event).filter(Event.id == event_id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found.")

    conn = db.query(GoogleDriveConnection).filter(
        GoogleDriveConnection.profile_id == user.id,
        GoogleDriveConnection.is_active.is_(True),
    ).first()
    if not conn:
        raise HTTPException(status_code=401, detail="Connect your Google Drive account via OAuth before importing.")

    folder_id = extract_folder_id(folder_url_or_id)
    token = await _get_valid_access_token(conn, db)

    async with httpx.AsyncClient(timeout=30.0) as client:
        r = await client.get(
            f"{GOOGLE_DRIVE_API}/files",
            params={
                "q": f"'{folder_id}' in parents and trashed = false and (mimeType contains 'image/')",
                "fields": "files(id, name, mimeType, size)",
                "pageSize": 100,
            },
            headers={"Authorization": f"Bearer {token}"},
        )
        if r.status_code != 200:
            raise HTTPException(status_code=r.status_code, detail=f"Failed to read folder contents: {r.text}")
        files = r.json().get("files", [])

    imp = GoogleDriveImport(
        event_id=event_id,
        connection_id=conn.id,
        folder_id=folder_id,
        status="running",
        total_files=len(files),
    )
    db.add(imp)
    db.commit()
    db.refresh(imp)

    new_ids: list[str] = []
    errors: list[str] = []
    skipped = 0

    async with httpx.AsyncClient(timeout=45.0) as client:
        for f in files:
            try:
                dl = await client.get(
                    f"{GOOGLE_DRIVE_API}/files/{f['id']}?alt=media",
                    headers={"Authorization": f"Bearer {token}"},
                )
                if dl.status_code != 200:
                    errors.append(f"{f['name']}: HTTP {dl.status_code}")
                    continue
                data = dl.content
                sha = compute_sha256(data)
                dup = db.query(Photograph).filter(
                    Photograph.event_id == event_id,
                    (Photograph.sha256_hash == sha) | (Photograph.drive_file_id == f["id"]),
                ).first()
                if dup:
                    skipped += 1
                    continue
                meta = save_event_photo(event_id, data, f["name"])
                photo = Photograph(
                    event_id=event_id,
                    uploaded_by=user.id,
                    original_filename=f["name"],
                    storage_path=meta["storage_path"],
                    thumbnail_path=meta["thumbnail_path"],
                    mime_type=meta["mime_type"],
                    file_size_bytes=meta["file_size_bytes"],
                    width=meta["width"],
                    height=meta["height"],
                    sha256_hash=meta["sha256_hash"],
                    perceptual_hash=meta.get("perceptual_hash") or None,
                    source="google_drive",
                    drive_file_id=f["id"],
                    processing_status="pending",
                )
                db.add(photo)
                db.commit()
                db.refresh(photo)
                new_ids.append(photo.id)
            except Exception as exc:
                errors.append(f"{f.get('name', f['id'])}: {exc}")

    imp.imported_files = len(new_ids)
    imp.skipped_duplicates = skipped
    imp.failed_files = len(errors)
    imp.error_log = errors
    imp.status = "completed"
    imp.updated_at = utcnow()
    db.commit()

    job_id = None
    if new_ids:
        job = ProcessingJob(
            event_id=event_id,
            job_type="face_processing",
            status="queued",
            total_items=len(new_ids),
            message=f"Processing {len(new_ids)} photos imported from Google Drive.",
            created_by=user.id,
        )
        db.add(job)
        db.commit()
        db.refresh(job)
        job_id = job.id
        asyncio.create_task(process_event_photos_job(job.id, event_id, new_ids, user.id))

    return {
        "import_id": imp.id,
        "total_files": imp.total_files,
        "imported_files": imp.imported_files,
        "skipped_duplicates": imp.skipped_duplicates,
        "failed_files": imp.failed_files,
        "errors": errors,
        "job_id": job_id,
    }
