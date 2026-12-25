import hashlib
import io
import uuid
from pathlib import Path
from PIL import Image, ImageOps
from fastapi import HTTPException, status

from app.core.config import get_settings

settings = get_settings()

ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
ALLOWED_MIME_TYPES = {"image/jpeg", "image/png", "image/webp", "image/jpg"}


def compute_sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def validate_image_bytes(data: bytes, filename: str) -> tuple[str, int, int, str]:
    """Validate image file size, format, and dimensions. Returns (ext, width, height, mime)."""
    max_bytes = settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024
    if not data:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Empty file uploaded.")
    if len(data) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds maximum allowed size of {settings.MAX_UPLOAD_SIZE_MB} MB.",
        )

    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported image format '{ext}'. Allowed: JPG, JPEG, PNG, WebP.",
        )

    try:
        with Image.open(io.BytesIO(data)) as img:
            img.verify()
        with Image.open(io.BytesIO(data)) as img:
            img = ImageOps.exif_transpose(img)
            width, height = img.size
            fmt = (img.format or "").upper()
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid or corrupted image file: {filename}",
        )

    mime_map = {
        "JPEG": "image/jpeg",
        "JPG": "image/jpeg",
        "PNG": "image/png",
        "WEBP": "image/webp",
    }
    mime = mime_map.get(fmt, "image/jpeg")
    if ext == ".jpg":
        ext = ".jpeg"
    return ext, width, height, mime


def save_event_photo(event_id: str, data: bytes, original_filename: str) -> dict:
    """Save original photograph and generate a crisp WebP thumbnail."""
    ext, width, height, mime = validate_image_bytes(data, original_filename)
    sha256 = compute_sha256(data)
    file_id = str(uuid.uuid4())

    event_dir = settings.storage_path / "uploads" / event_id
    thumb_dir = settings.storage_path / "thumbnails" / event_id
    event_dir.mkdir(parents=True, exist_ok=True)
    thumb_dir.mkdir(parents=True, exist_ok=True)

    photo_path = event_dir / f"{file_id}{ext}"
    thumb_path = thumb_dir / f"{file_id}.webp"

    photo_path.write_bytes(data)

    # Create thumbnail
    with Image.open(io.BytesIO(data)) as img:
        img = ImageOps.exif_transpose(img)
        if img.mode not in ("RGB", "RGBA"):
            img = img.convert("RGB")
        elif img.mode == "RGBA":
            bg = Image.new("RGB", img.size, (15, 23, 42))
            bg.paste(img, mask=img.split()[3])
            img = bg
        img.thumbnail((640, 640), Image.Resampling.LANCZOS)
        img.save(thumb_path, format="WEBP", quality=82)

    return {
        "storage_path": str(photo_path),
        "thumbnail_path": str(thumb_path),
        "width": width,
        "height": height,
        "mime_type": mime,
        "file_size_bytes": len(data),
        "sha256_hash": sha256,
    }


def save_cover_image(event_id: str, data: bytes, original_filename: str) -> str:
    ext, _, _, _ = validate_image_bytes(data, original_filename)
    cover_dir = settings.storage_path / "covers"
    cover_dir.mkdir(parents=True, exist_ok=True)
    out = cover_dir / f"{event_id}{ext}"
    out.write_bytes(data)
    return str(out)
