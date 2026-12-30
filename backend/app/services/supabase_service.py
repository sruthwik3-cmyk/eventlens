"""
Supabase integration for EventLens.

Provides:
- Supabase Auth (organizer registration / login with role-based access)
- Supabase Storage (private photo buckets with signed URLs)
- Falls back gracefully to local JWT auth + local filesystem when
  SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are not configured.

NEVER expose SUPABASE_SERVICE_ROLE_KEY to the frontend.
All Supabase operations happen server-side only.
"""
from __future__ import annotations

import io
import logging
import uuid
from pathlib import Path
from typing import Optional

from app.core.config import get_settings

logger = logging.getLogger(__name__)
settings = get_settings()

# ── Lazy Supabase client (only constructed when credentials present) ─────────
_supabase_client = None


def get_supabase():
    """Return a Supabase admin client (service-role key).  Returns None if not configured."""
    global _supabase_client
    if _supabase_client is not None:
        return _supabase_client
    if not settings.supabase_configured:
        return None
    try:
        from supabase import create_client, Client  # type: ignore
        _supabase_client = create_client(
            settings.SUPABASE_URL,
            settings.SUPABASE_SERVICE_ROLE_KEY,   # service-role — backend only!
        )
        logger.info("Supabase admin client initialized: %s", settings.SUPABASE_URL[:40])
        return _supabase_client
    except Exception as exc:
        logger.error("Could not initialize Supabase client: %s", exc)
        return None


# ══════════════════════════════════════════════════════════════════════════════
# STORAGE
# ══════════════════════════════════════════════════════════════════════════════

def _bucket_key(event_id: str, filename: str) -> str:
    """Build a namespaced storage path: events/<event_id>/<filename>"""
    return f"events/{event_id}/{filename}"


def _thumb_key(event_id: str, filename: str) -> str:
    return f"thumbnails/{event_id}/{filename}"


def upload_photo_to_supabase(
    event_id: str,
    file_data: bytes,
    original_filename: str,
    mime_type: str = "image/jpeg",
) -> dict:
    """
    Upload an event photo to Supabase private storage bucket.
    Returns storage_path and thumbnail_path keys (not public URLs).

    Falls back to local filesystem when Supabase is not configured.
    """
    sb = get_supabase()
    if sb is None:
        # Supabase not configured — fall back to local storage
        from app.services.storage_service import save_event_photo
        return save_event_photo(event_id, file_data, original_filename)

    file_id = str(uuid.uuid4())
    ext = Path(original_filename).suffix.lower() or ".jpg"
    storage_key = _bucket_key(event_id, f"{file_id}{ext}")

    try:
        # Upload original
        sb.storage.from_(settings.SUPABASE_STORAGE_BUCKET).upload(
            path=storage_key,
            file=file_data,
            file_options={"content-type": mime_type, "upsert": "false"},
        )

        # Generate and upload thumbnail via Pillow
        from PIL import Image, ImageOps
        thumb_key = _thumb_key(event_id, f"{file_id}.webp")
        with Image.open(io.BytesIO(file_data)) as img:
            img = ImageOps.exif_transpose(img)
            if img.mode not in ("RGB",):
                img = img.convert("RGB")
            img.thumbnail((640, 640), Image.Resampling.LANCZOS)
            buf = io.BytesIO()
            img.save(buf, format="WEBP", quality=82)
            thumb_bytes = buf.getvalue()

        sb.storage.from_(settings.SUPABASE_STORAGE_BUCKET).upload(
            path=thumb_key,
            file=thumb_bytes,
            file_options={"content-type": "image/webp", "upsert": "false"},
        )

        # Get dimensions
        from PIL import Image as PILImage
        with PILImage.open(io.BytesIO(file_data)) as img2:
            img2 = ImageOps.exif_transpose(img2)
            w, h = img2.size

        # Compute hashes (SHA-256 + dHash) locally
        from app.services.storage_service import compute_sha256, compute_dhash
        sha = compute_sha256(file_data)
        dhash = compute_dhash(file_data)

        return {
            "storage_path": storage_key,       # Supabase storage key
            "thumbnail_path": thumb_key,
            "width": w,
            "height": h,
            "mime_type": mime_type,
            "file_size_bytes": len(file_data),
            "sha256_hash": sha,
            "perceptual_hash": dhash,
            "storage_backend": "supabase",
        }

    except Exception as exc:
        logger.error("Supabase upload failed for %s: %s", original_filename, exc)
        # Never silently fall back to ephemeral local storage when Supabase is configured
        raise RuntimeError(f"Private cloud storage upload failed for '{original_filename}': {exc}") from exc


def upload_cover_to_supabase(event_id: str, file_data: bytes, ext: str, mime_type: str = "image/jpeg") -> str:
    """Upload event cover image to private Supabase Storage bucket."""
    sb = get_supabase()
    if sb is None:
        from app.services.storage_service import save_cover_image
        return save_cover_image(event_id, file_data, f"cover{ext}")
    cover_key = f"covers/{event_id}/{uuid.uuid4()}{ext}"
    sb.storage.from_(settings.SUPABASE_STORAGE_BUCKET).upload(
        path=cover_key,
        file=file_data,
        file_options={"content-type": mime_type, "upsert": "true"},
    )
    return cover_key


def download_photo_bytes_from_supabase(storage_path: str) -> bytes | None:
    """Download raw image bytes from private Supabase Storage bucket."""
    sb = get_supabase()
    if sb is None or not (storage_path.startswith("events/") or storage_path.startswith("thumbnails/")):
        return None
    try:
        data = sb.storage.from_(settings.SUPABASE_STORAGE_BUCKET).download(storage_path)
        return bytes(data) if data else None
    except Exception as exc:
        logger.error("Supabase download failed for %s: %s", storage_path, exc)
        return None


def get_signed_photo_url(storage_path: str, expires_in: int = 1800) -> str:
    """
    Generate a short-lived signed URL for a private Supabase Storage file.
    Falls back to the local signed URL mechanism when Supabase is not configured.
    """
    sb = get_supabase()
    if sb is None or not (storage_path.startswith("events/") or storage_path.startswith("thumbnails/") or storage_path.startswith("covers/")):
        # Local path — use HMAC signed URL
        return ""   # caller uses build_signed_photo_url from security.py

    try:
        resp = sb.storage.from_(settings.SUPABASE_STORAGE_BUCKET).create_signed_url(
            path=storage_path,
            expires_in=expires_in,
        )
        return resp.get("signedURL") or resp.get("signed_url") or ""
    except Exception as exc:
        logger.warning("Could not generate Supabase signed URL for %s: %s", storage_path, exc)
        return ""


def delete_photo_from_supabase(storage_path: str, thumbnail_path: str | None = None) -> None:
    """Delete photo and thumbnail from Supabase Storage (or local filesystem)."""
    sb = get_supabase()

    paths_to_delete = [p for p in [storage_path, thumbnail_path] if p]

    if sb and (storage_path.startswith("events/") or storage_path.startswith("thumbnails/") or storage_path.startswith("covers/")):
        try:
            sb.storage.from_(settings.SUPABASE_STORAGE_BUCKET).remove(paths_to_delete)
            logger.info("Deleted from Supabase Storage: %s", paths_to_delete)
        except Exception as exc:
            logger.warning("Supabase delete failed: %s", exc)
    else:
        # Local filesystem
        for p in paths_to_delete:
            try:
                Path(p).unlink(missing_ok=True)
            except Exception:
                pass


def ensure_storage_bucket() -> bool:
    """
    Ensure the private storage bucket exists in Supabase.
    Called once at startup if Supabase is configured.
    Returns True on success, False otherwise.
    """
    sb = get_supabase()
    if sb is None:
        return False
    try:
        buckets = [b.name for b in sb.storage.list_buckets()]
        if settings.SUPABASE_STORAGE_BUCKET not in buckets:
            sb.storage.create_bucket(
                settings.SUPABASE_STORAGE_BUCKET,
                options={"public": False},   # private bucket — signed URLs only
            )
            logger.info("Created Supabase storage bucket: %s", settings.SUPABASE_STORAGE_BUCKET)
        else:
            logger.info("Supabase storage bucket already exists: %s", settings.SUPABASE_STORAGE_BUCKET)
        return True
    except Exception as exc:
        logger.warning("Could not ensure Supabase bucket: %s", exc)
        return False


# ══════════════════════════════════════════════════════════════════════════════
# AUTH  (Supabase Auth as identity provider)
# ══════════════════════════════════════════════════════════════════════════════

def supabase_sign_up(email: str, password: str, full_name: str) -> dict:
    """
    Register a new user in Supabase Auth.
    Returns {"user_id": str, "email": str} on success.
    Raises ValueError on failure.
    """
    sb = get_supabase()
    if sb is None:
        raise ValueError("Supabase Auth is not configured.")
    try:
        resp = sb.auth.sign_up({
            "email": email,
            "password": password,
            "options": {"data": {"full_name": full_name}},
        })
        if not resp.user:
            raise ValueError("Sign-up returned no user.")
        return {"user_id": resp.user.id, "email": resp.user.email}
    except Exception as exc:
        raise ValueError(f"Supabase sign-up failed: {exc}") from exc


def supabase_sign_in(email: str, password: str) -> dict:
    """
    Sign in with Supabase Auth.
    Returns {"user_id": str, "email": str, "access_token": str, "refresh_token": str}.
    """
    sb = get_supabase()
    if sb is None:
        raise ValueError("Supabase Auth is not configured.")
    try:
        resp = sb.auth.sign_in_with_password({"email": email, "password": password})
        if not resp.user or not resp.session:
            raise ValueError("Invalid credentials.")
        return {
            "user_id": resp.user.id,
            "email": resp.user.email,
            "access_token": resp.session.access_token,
            "refresh_token": resp.session.refresh_token,
        }
    except Exception as exc:
        raise ValueError(f"Supabase sign-in failed: {exc}") from exc


def supabase_get_user(access_token: str) -> Optional[dict]:
    """Validate a Supabase JWT and return the user dict, or None if invalid."""
    sb = get_supabase()
    if sb is None:
        return None
    try:
        resp = sb.auth.get_user(access_token)
        if resp and resp.user:
            return {"user_id": resp.user.id, "email": resp.user.email}
    except Exception:
        pass
    return None


def supabase_delete_user(user_id: str) -> bool:
    """Delete a user from Supabase Auth (admin only)."""
    sb = get_supabase()
    if sb is None:
        return False
    try:
        sb.auth.admin.delete_user(user_id)
        return True
    except Exception as exc:
        logger.warning("Could not delete Supabase user %s: %s", user_id, exc)
        return False
