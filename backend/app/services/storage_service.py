import hashlib
import io
import uuid
from pathlib import Path
import numpy as np
from PIL import Image, ImageOps
from fastapi import HTTPException, status

from app.core.config import get_settings

settings = get_settings()

ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
ALLOWED_MIME_TYPES = {"image/jpeg", "image/png", "image/webp", "image/jpg"}


def compute_sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def compute_dhash(data: bytes, hash_size: int = 8) -> str:
    """Compute a 64-bit difference perceptual hash (dHash) as a 16-char hex string."""
    try:
        with Image.open(io.BytesIO(data)) as img:
            img = ImageOps.exif_transpose(img).convert("L")
            img = img.resize((hash_size + 1, hash_size), Image.Resampling.LANCZOS)
            pixels = np.asarray(img, dtype=np.int16)
            diff = pixels[:, 1:] > pixels[:, :-1]
            bits = diff.flatten().astype(np.uint8)
            hex_chars = []
            for i in range(0, len(bits), 4):
                nibble = (bits[i] << 3) | (bits[i + 1] << 2) | (bits[i + 2] << 1) | bits[i + 3]
                hex_chars.append(f"{nibble:x}")
            return "".join(hex_chars)
    except Exception:
        return ""


def hamming_distance(hash_a: str | None, hash_b: str | None) -> int:
    """Compute Hamming distance between two equal-length hex perceptual hashes."""
    if not hash_a or not hash_b or len(hash_a) != len(hash_b):
        return 999
    try:
        xor = int(hash_a, 16) ^ int(hash_b, 16)
        return xor.bit_count()
    except ValueError:
        return 999


def assess_image_quality(width: int, height: int, blur_score: float | None, brightness: float | None = None) -> list[str]:
    """Return human-readable quality warnings for an event photograph or selfie."""
    warnings: list[str] = []
    if width < 320 or height < 320:
        warnings.append("low_resolution")
    if blur_score is not None and blur_score < 60.0:
        warnings.append("blurry")
    if brightness is not None and brightness < 45.0:
        warnings.append("dark_exposure")
    if brightness is not None and brightness > 225.0:
        warnings.append("overexposed")
    return warnings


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

    # Protect against decompression bombs (50 MP max)
    Image.MAX_IMAGE_PIXELS = 50_000_000

    try:
        with Image.open(io.BytesIO(data)) as img:
            img.verify()
        with Image.open(io.BytesIO(data)) as img:
            fmt = (img.format or "").upper()
            img = ImageOps.exif_transpose(img)
            width, height = img.size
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
    if fmt not in mime_map:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported actual image content '{fmt or 'unknown'}' in '{filename}'. Allowed: JPEG, PNG, WebP.",
        )
    if width < 16 or height < 16:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Image dimensions ({width}x{height}) are too small.",
        )

    mime = mime_map[fmt]
    if ext == ".jpg":
        ext = ".jpeg"
    return ext, width, height, mime


def save_event_photo(event_id: str, data: bytes, original_filename: str) -> dict:
    """Save original photograph and generate a crisp WebP thumbnail."""
    ext, width, height, mime = validate_image_bytes(data, original_filename)
    sha256 = compute_sha256(data)
    dhash = compute_dhash(data)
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
        "perceptual_hash": dhash,
    }


def save_cover_image(event_id: str, data: bytes, original_filename: str) -> str:
    ext, _, _, _ = validate_image_bytes(data, original_filename)
    cover_dir = settings.storage_path / "covers"
    cover_dir.mkdir(parents=True, exist_ok=True)
    out = cover_dir / f"{event_id}{ext}"
    out.write_bytes(data)
    return str(out)
