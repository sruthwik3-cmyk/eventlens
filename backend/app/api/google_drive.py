import asyncio
import re
from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode
import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import (
    require_admin,
    create_oauth_state_token,
    verify_oauth_state_token,
    log_audit_event,
)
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
from app.services.storage_service import (
    save_event_photo,
    validate_image_bytes,
    compute_sha256,
    compute_dhash,
    hamming_distance,
)
from app.services.supabase_service import upload_photo_to_supabase
from app.services.processing_service import process_event_photos_job

router = APIRouter(prefix="/google-drive", tags=["Google Drive Integration"])
settings = get_settings()

GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_DRIVE_API = "https://www.googleapis.com/drive/v3"
DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.readonly openid email"
SUPPORTED_DRIVE_IMAGE_MIMES = {"image/jpeg", "image/jpg", "image/png", "image/webp"}


def _ensure_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def extract_drive_resource(url_or_id: str) -> tuple[str, str]:
    """
    Recognize Google Drive folder URLs, individual file URLs, and raw IDs.
    Returns (resource_id, hint) where hint is 'folder', 'file', or 'auto'.
    """
    raw = (url_or_id or "").strip()
    if not raw:
        raise HTTPException(status_code=400, detail="Please enter a Google Drive folder URL, file URL, or ID.")

    # Folder URL: /drive/folders/<ID> or /drive/u/0/folders/<ID>
    m_folder = re.search(r"/folders/([a-zA-Z0-9_-]{10,})", raw)
    if m_folder:
        return m_folder.group(1), "folder"

    # File URL: /file/d/<ID>/view or /d/<ID>
    m_file = re.search(r"/file/d/([a-zA-Z0-9_-]{10,})", raw)
    if m_file:
        return m_file.group(1), "file"

    # Query param URL: open?id=<ID> or uc?id=<ID> or ?id=<ID>
    m_id = re.search(r"[?&]id=([a-zA-Z0-9_-]{10,})", raw)
    if m_id:
        return m_id.group(1), "auto"

    # Raw Google Drive ID validation
    if re.fullmatch(r"[a-zA-Z0-9_-]{10,120}", raw):
        return raw, "auto"

    raise HTTPException(
        status_code=400,
        detail=(
            "Invalid Google Drive link. Supported formats: "
            "folder URL (drive.google.com/drive/folders/...), "
            "file URL (drive.google.com/file/d/.../view), or a raw Drive ID."
        ),
    )


def extract_folder_id(url_or_id: str) -> str:
    """Backward-compatible helper returning only the resource ID."""
    rid, _ = extract_drive_resource(url_or_id)
    return rid


@router.get("/status")
def drive_status(user: Profile = Depends(require_admin), db: Session = Depends(get_db)):
    conn = db.query(GoogleDriveConnection).filter(
        GoogleDriveConnection.profile_id == user.id,
        GoogleDriveConnection.is_active.is_(True),
    ).first()
    exp = _ensure_utc(conn.token_expires_at) if conn else None
    is_expired = bool(exp and exp <= datetime.now(timezone.utc))
    return {
        "oauth_configured": settings.google_drive_configured,
        "connected": bool(conn and (conn.access_token or conn.refresh_token)),
        "token_expired": is_expired,
        "has_refresh_token": bool(conn and conn.refresh_token),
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
                "Add GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REDIRECT_URI to your environment variables. "
                "In the meantime, you can use Direct Upload or ZIP Upload."
            ),
        )
    # Signed CSRF state token bound to authenticated organizer's exact DB user ID
    state_token = create_oauth_state_token(purpose="google_drive_connect", user_id=user.id, expires_minutes=10)
    params = {
        "client_id": settings.GOOGLE_CLIENT_ID,
        "redirect_uri": settings.GOOGLE_REDIRECT_URI,
        "response_type": "code",
        "scope": DRIVE_SCOPE,
        "access_type": "offline",
        "prompt": "consent select_account",
        "include_granted_scopes": "true",
        "state": state_token,
    }
    return {"auth_url": f"{GOOGLE_AUTH_URL}?{urlencode(params)}"}


@router.get("/callback")
async def google_drive_callback(
    request: Request,
    code: str | None = Query(default=None),
    state: str | None = Query(default=None),
    error: str | None = Query(default=None),
    db: Session = Depends(get_db),
):
    fe_page = f"{settings.FRONTEND_BASE_URL.rstrip('/')}/admin/drive-import"
    if error or not code:
        msg = "Google Drive authorization was cancelled or denied." if error == "access_denied" else (error or "Missing authorization code.")
        return RedirectResponse(url=f"{fe_page}?{urlencode({'drive_error': msg})}")

    if not settings.google_drive_configured:
        return RedirectResponse(url=f"{fe_page}?{urlencode({'drive_error': 'Google OAuth is not configured on this server.'})}")

    try:
        state_payload = verify_oauth_state_token(state, expected_purpose="google_drive_connect")
        profile_id = state_payload.get("sub")
        if not profile_id or profile_id == "anonymous":
            raise HTTPException(status_code=400, detail="Invalid OAuth state user binding.")
    except HTTPException as exc:
        return RedirectResponse(url=f"{fe_page}?{urlencode({'drive_error': exc.detail})}")

    user = db.query(Profile).filter(Profile.id == profile_id, Profile.is_active.is_(True)).first()
    if not user:
        return RedirectResponse(url=f"{fe_page}?{urlencode({'drive_error': 'Organizer account not found or inactive.'})}")

    try:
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
                reason = "OAuth token exchange failed. Verify Authorized Redirect URI in Google Cloud Console."
                try:
                    err_code = tok_resp.json().get("error")
                    if err_code == "redirect_uri_mismatch":
                        reason = f"Redirect URI mismatch. Configure '{settings.GOOGLE_REDIRECT_URI}' in Google Cloud Console."
                except Exception:
                    pass
                return RedirectResponse(url=f"{fe_page}?{urlencode({'drive_error': reason})}")

            tok_data = tok_resp.json()
            access_token = tok_data["access_token"]
            refresh_token = tok_data.get("refresh_token")
            expires_in = int(tok_data.get("expires_in", 3600))
            granted_scopes = tok_data.get("scope", DRIVE_SCOPE)

            email = None
            user_resp = await client.get(
                "https://www.googleapis.com/oauth2/v3/userinfo",
                headers={"Authorization": f"Bearer {access_token}"},
            )
            if user_resp.status_code == 200:
                email = user_resp.json().get("email")
    except Exception:
        return RedirectResponse(url=f"{fe_page}?{urlencode({'drive_error': 'Network error while connecting to Google OAuth.'})}")

    conn = db.query(GoogleDriveConnection).filter(GoogleDriveConnection.profile_id == user.id).first()
    if not conn:
        conn = GoogleDriveConnection(profile_id=user.id)
        db.add(conn)
    conn.access_token = access_token
    if refresh_token:
        conn.refresh_token = refresh_token
    conn.token_expires_at = datetime.now(timezone.utc) + timedelta(seconds=expires_in)
    conn.google_email = email
    conn.scopes = granted_scopes
    conn.is_active = True
    conn.updated_at = utcnow()
    db.commit()

    log_audit_event(
        db,
        action="GOOGLE_DRIVE_CONNECTED",
        summary=f"Connected Google Drive account ({email or 'verified'})",
        actor_id=user.id,
        ip_address=request.client.host if request.client else None,
    )
    return RedirectResponse(url=f"{fe_page}?connected=true")


@router.post("/disconnect")
async def disconnect_google_drive(
    request: Request,
    user: Profile = Depends(require_admin),
    db: Session = Depends(get_db),
):
    conn = db.query(GoogleDriveConnection).filter(GoogleDriveConnection.profile_id == user.id).first()
    if not conn:
        return {"message": "Google Drive is not connected."}

    # Best-effort revoke at Google
    token_to_revoke = conn.refresh_token or conn.access_token
    if token_to_revoke:
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                await client.post("https://oauth2.googleapis.com/revoke", data={"token": token_to_revoke})
        except Exception:
            pass

    conn.access_token = None
    conn.refresh_token = None
    conn.token_expires_at = None
    conn.is_active = False
    conn.updated_at = utcnow()
    db.commit()

    log_audit_event(
        db,
        action="GOOGLE_DRIVE_DISCONNECTED",
        summary="Disconnected Google Drive OAuth connection.",
        actor_id=user.id,
        ip_address=request.client.host if request.client else None,
    )
    return {"message": "Google Drive disconnected successfully."}


async def _get_valid_access_token(conn: GoogleDriveConnection, db: Session) -> str:
    exp = _ensure_utc(conn.token_expires_at)
    if conn.access_token and exp and exp > datetime.now(timezone.utc) + timedelta(minutes=2):
        return conn.access_token

    if not conn.refresh_token or not settings.google_drive_configured:
        conn.is_active = False
        db.commit()
        raise HTTPException(
            status_code=401,
            detail="Google Drive access token expired and no refresh token is available. Please reconnect your Google Drive account.",
        )

    try:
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
    except Exception:
        raise HTTPException(status_code=502, detail="Could not reach Google OAuth server to refresh access token.")

    if r.status_code != 200:
        conn.is_active = False
        conn.access_token = None
        db.commit()
        raise HTTPException(
            status_code=401,
            detail="Google Drive authorization was revoked or expired. Please reconnect your Google account.",
        )

    d = r.json()
    conn.access_token = d["access_token"]
    conn.token_expires_at = datetime.now(timezone.utc) + timedelta(seconds=int(d.get("expires_in", 3600)))
    if d.get("refresh_token"):
        conn.refresh_token = d["refresh_token"]
    conn.updated_at = utcnow()
    db.commit()
    return conn.access_token


def _translate_drive_error(status_code: int, resource_label: str = "folder or file") -> str:
    if status_code == 401:
        return "Google Drive authorization expired or was revoked. Please reconnect your Google account."
    if status_code == 403:
        return (
            f"Access denied to this Google Drive {resource_label}. "
            "Ensure the connected Google account has read permission (or share the folder with it)."
        )
    if status_code == 404:
        return (
            f"Google Drive {resource_label} not found. "
            "Check that the URL/ID is correct and that it is accessible to your connected Google account."
        )
    if status_code == 429:
        return "Google Drive API rate limit reached. Please wait a moment and retry."
    return f"Google Drive API returned HTTP {status_code}."


@router.get("/folders")
async def list_drive_folders(user: Profile = Depends(require_admin), db: Session = Depends(get_db)):
    conn = db.query(GoogleDriveConnection).filter(
        GoogleDriveConnection.profile_id == user.id,
        GoogleDriveConnection.is_active.is_(True),
    ).first()
    if not conn:
        raise HTTPException(status_code=401, detail="Google Drive is not connected.")

    token = await _get_valid_access_token(conn, db)
    folders: list[dict] = []
    page_token: str | None = None

    async with httpx.AsyncClient(timeout=20.0) as client:
        for _ in range(10):  # up to 1,000 folders
            params: dict = {
                "q": "mimeType = 'application/vnd.google-apps.folder' and trashed = false",
                "fields": "nextPageToken, files(id, name, modifiedTime)",
                "pageSize": 100,
                "supportsAllDrives": "true",
                "includeItemsFromAllDrives": "true",
            }
            if page_token:
                params["pageToken"] = page_token
            r = await client.get(
                f"{GOOGLE_DRIVE_API}/files",
                params=params,
                headers={"Authorization": f"Bearer {token}"},
            )
            if r.status_code != 200:
                raise HTTPException(status_code=r.status_code, detail=_translate_drive_error(r.status_code, "folders"))
            payload = r.json()
            folders.extend(payload.get("files", []))
            page_token = payload.get("nextPageToken")
            if not page_token:
                break

    return {"folders": folders}


@router.get("/imports")
def list_drive_imports(
    event_id: str | None = Query(default=None),
    user: Profile = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Return Drive import history strictly scoped to the authenticated organizer's events."""
    my_event_ids = [r[0] for r in db.query(Event.id).filter(Event.created_by == user.id).all()]
    if not my_event_ids:
        return []
    q = db.query(GoogleDriveImport).filter(GoogleDriveImport.event_id.in_(my_event_ids))
    if event_id:
        if event_id not in my_event_ids:
            raise HTTPException(status_code=404, detail="Event not found.")
        q = q.filter(GoogleDriveImport.event_id == event_id)
    rows = q.order_by(GoogleDriveImport.created_at.desc()).limit(25).all()
    return [
        {
            "id": r.id,
            "event_id": r.event_id,
            "folder_id": r.folder_id,
            "folder_name": r.folder_name,
            "status": r.status,
            "total_files": r.total_files,
            "imported_files": r.imported_files,
            "skipped_duplicates": r.skipped_duplicates,
            "failed_files": r.failed_files,
            "error_log": r.error_log or [],
            "created_at": r.created_at,
        }
        for r in rows
    ]


@router.post("/import")
async def import_from_drive(
    request: Request,
    event_id: str = Query(...),
    folder_url_or_id: str = Query(...),
    user: Profile = Depends(require_admin),
    db: Session = Depends(get_db),
):
    # CRITICAL: strictly verify organizer owns the target event
    event = db.query(Event).filter(Event.id == event_id, Event.created_by == user.id).first()
    if not event:
        raise HTTPException(status_code=404, detail="Event not found.")

    conn = db.query(GoogleDriveConnection).filter(
        GoogleDriveConnection.profile_id == user.id,
        GoogleDriveConnection.is_active.is_(True),
    ).first()
    if not conn:
        raise HTTPException(status_code=401, detail="Connect your Google Drive account via OAuth before importing.")

    resource_id, _hint = extract_drive_resource(folder_url_or_id)
    token = await _get_valid_access_token(conn, db)

    # Step 1: Verify resource exists, permissions allow reading, and determine folder vs single file
    async with httpx.AsyncClient(timeout=30.0) as client:
        meta_resp = await client.get(
            f"{GOOGLE_DRIVE_API}/files/{resource_id}",
            params={
                "fields": "id, name, mimeType, size, trashed, capabilities(canDownload)",
                "supportsAllDrives": "true",
            },
            headers={"Authorization": f"Bearer {token}"},
        )
        if meta_resp.status_code != 200:
            raise HTTPException(
                status_code=meta_resp.status_code if meta_resp.status_code in (401, 403, 404, 429) else 400,
                detail=_translate_drive_error(meta_resp.status_code, "folder or file"),
            )
        meta_info = meta_resp.json()
        if meta_info.get("trashed"):
            raise HTTPException(status_code=404, detail="The selected Google Drive folder or file is in the trash.")

        resource_name = meta_info.get("name") or resource_id
        resource_mime = meta_info.get("mimeType") or ""

        files: list[dict] = []
        if resource_mime == "application/vnd.google-apps.folder":
            # Full paginated folder listing (supports large folders > 100 photos)
            page_token: str | None = None
            while True:
                params = {
                    "q": f"'{resource_id}' in parents and trashed = false and mimeType contains 'image/'",
                    "fields": "nextPageToken, files(id, name, mimeType, size)",
                    "pageSize": 100,
                    "supportsAllDrives": "true",
                    "includeItemsFromAllDrives": "true",
                }
                if page_token:
                    params["pageToken"] = page_token
                lr = await client.get(
                    f"{GOOGLE_DRIVE_API}/files",
                    params=params,
                    headers={"Authorization": f"Bearer {token}"},
                )
                if lr.status_code != 200:
                    raise HTTPException(
                        status_code=lr.status_code if lr.status_code in (401, 403, 404, 429) else 400,
                        detail=_translate_drive_error(lr.status_code, "folder"),
                    )
                data_page = lr.json()
                files.extend(data_page.get("files", []))
                page_token = data_page.get("nextPageToken")
                if not page_token:
                    break
        elif resource_mime.startswith("image/"):
            can_dl = (meta_info.get("capabilities") or {}).get("canDownload", True)
            if not can_dl:
                raise HTTPException(status_code=403, detail=f"Download permission is disabled for '{resource_name}' in Google Drive.")
            files = [meta_info]
        else:
            raise HTTPException(
                status_code=400,
                detail=f"'{resource_name}' is not a Google Drive folder or supported image file (type: {resource_mime}).",
            )

    if not files:
        return {
            "import_id": None,
            "folder_name": resource_name,
            "total_files": 0,
            "imported_files": 0,
            "skipped_duplicates": 0,
            "failed_files": 0,
            "errors": [],
            "message": f"No image files found inside '{resource_name}'.",
            "job_id": None,
        }

    imp = GoogleDriveImport(
        event_id=event_id,
        connection_id=conn.id,
        folder_id=resource_id,
        folder_name=resource_name,
        status="running",
        total_files=len(files),
    )
    db.add(imp)
    db.commit()
    db.refresh(imp)

    new_ids: list[str] = []
    errors: list[str] = []
    skipped = 0

    existing_hash_rows = (
        db.query(Photograph.id, Photograph.perceptual_hash)
        .filter(Photograph.event_id == event_id, Photograph.perceptual_hash.is_not(None))
        .all()
    )

    async with httpx.AsyncClient(timeout=60.0) as client:
        for f in files:
            fname = f.get("name") or f["id"]
            try:
                dl = await client.get(
                    f"{GOOGLE_DRIVE_API}/files/{f['id']}",
                    params={"alt": "media", "supportsAllDrives": "true"},
                    headers={"Authorization": f"Bearer {token}"},
                )
                if dl.status_code != 200:
                    errors.append(f"{fname}: {_translate_drive_error(dl.status_code, 'file')}")
                    continue
                raw_bytes = dl.content

                # Strictly validate real image bytes, format, dimensions, and size
                _, _, _, validated_mime = validate_image_bytes(raw_bytes, fname)

                sha = compute_sha256(raw_bytes)
                dup = db.query(Photograph).filter(
                    Photograph.event_id == event_id,
                    (Photograph.sha256_hash == sha) | (Photograph.drive_file_id == f["id"]),
                ).first()
                if dup:
                    skipped += 1
                    continue

                # Store in private Supabase Storage when configured, else local filesystem
                if settings.supabase_configured:
                    meta = upload_photo_to_supabase(event_id, raw_bytes, fname, validated_mime)
                else:
                    meta = save_event_photo(event_id, raw_bytes, fname)

                new_dhash = meta.get("perceptual_hash") or compute_dhash(raw_bytes) or ""
                is_near_dup = False
                dup_of_id = None
                if new_dhash:
                    for ex_id, ex_hash in existing_hash_rows:
                        if hamming_distance(new_dhash, ex_hash) <= 6:
                            is_near_dup = True
                            dup_of_id = ex_id
                            break

                photo = Photograph(
                    event_id=event_id,
                    uploaded_by=user.id,
                    original_filename=fname,
                    storage_path=meta["storage_path"],
                    thumbnail_path=meta.get("thumbnail_path"),
                    mime_type=meta["mime_type"],
                    file_size_bytes=meta["file_size_bytes"],
                    width=meta.get("width"),
                    height=meta.get("height"),
                    sha256_hash=meta["sha256_hash"],
                    perceptual_hash=new_dhash or None,
                    is_near_duplicate=is_near_dup,
                    duplicate_of_photo_id=dup_of_id,
                    source="google_drive",
                    drive_file_id=f["id"],
                    processing_status="pending",
                )
                db.add(photo)
                db.commit()
                db.refresh(photo)
                new_ids.append(photo.id)
                if new_dhash:
                    existing_hash_rows.append((photo.id, new_dhash))
            except HTTPException as exc:
                errors.append(f"{fname}: {exc.detail}")
            except Exception as exc:
                db.rollback()
                errors.append(f"{fname}: {exc}")

    imp.imported_files = len(new_ids)
    imp.skipped_duplicates = skipped
    imp.failed_files = len(errors)
    imp.error_log = errors[:100]
    if len(new_ids) == 0 and len(errors) > 0:
        imp.status = "failed"
    elif len(errors) > 0:
        imp.status = "partial"
    else:
        imp.status = "completed"
    imp.updated_at = utcnow()
    db.commit()

    log_audit_event(
        db,
        action="GOOGLE_DRIVE_IMPORT",
        summary=(
            f"Drive import from '{resource_name}': {imp.imported_files} imported, "
            f"{imp.skipped_duplicates} skipped, {imp.failed_files} failed."
        ),
        actor_id=user.id,
        event_id=event_id,
        ip_address=request.client.host if request.client else None,
    )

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
        "folder_name": resource_name,
        "status": imp.status,
        "total_files": imp.total_files,
        "imported_files": imp.imported_files,
        "skipped_duplicates": imp.skipped_duplicates,
        "failed_files": imp.failed_files,
        "errors": errors,
        "job_id": job_id,
    }
