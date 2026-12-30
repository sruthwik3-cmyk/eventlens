from datetime import datetime, timedelta, timezone
from collections import defaultdict, deque
from typing import Optional
import hashlib
import hmac
import secrets
import time
import bcrypt
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.database.session import get_db

settings = get_settings()
bearer_scheme = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    salt = bcrypt.gensalt(rounds=12)
    return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")


def verify_password(plain_password: str, password_hash: str) -> bool:
    try:
        return bcrypt.checkpw(plain_password.encode("utf-8"), password_hash.encode("utf-8"))
    except Exception:
        return False


def create_access_token(user_id: str, role: str, email: str, expires_delta: Optional[timedelta] = None) -> str:
    expire = datetime.now(timezone.utc) + (
        expires_delta or timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    )
    payload = {
        "sub": user_id,
        "role": role,
        "email": email,
        "exp": expire,
        "iat": datetime.now(timezone.utc),
    }
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def decode_access_token(token: str) -> dict:
    try:
        return jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired. Please sign in again.",
        )
    except jwt.InvalidTokenError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token.",
        )


def generate_event_token() -> str:
    return secrets.token_urlsafe(24)


def generate_event_code(year: Optional[int] = None) -> str:
    yr = year or datetime.now(timezone.utc).year
    suffix = secrets.token_hex(3).upper()
    return f"EVT-{yr}-{suffix}"


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
):
    from app.models.entities import Profile

    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )
    payload = decode_access_token(credentials.credentials)
    user_id = payload.get("sub")
    if not user_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token payload.")

    user = db.query(Profile).filter(Profile.id == user_id, Profile.is_active.is_(True)).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Account not found or inactive.")
    return user


def get_optional_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
):
    from app.models.entities import Profile

    if not credentials or not credentials.credentials:
        return None
    try:
        payload = decode_access_token(credentials.credentials)
        user_id = payload.get("sub")
        if not user_id:
            return None
        return db.query(Profile).filter(Profile.id == user_id, Profile.is_active.is_(True)).first()
    except HTTPException:
        return None


def is_platform_admin_user(user) -> bool:
    """True only for explicitly authorized platform administrators."""
    if not user:
        return False
    if getattr(user, "role", None) == "superadmin":
        return True
    if bool(getattr(user, "is_platform_admin", False)):
        return True
    if user.email and user.email.lower() in settings.platform_admin_emails_list:
        return True
    return False


def is_organizer_role(role: str | None) -> bool:
    return role in ("admin", "organizer", "superadmin")


def get_user_from_raw_token(raw_token: str | None, db: Session):
    """Resolve an active user from a raw JWT string (used for WebSocket auth)."""
    from app.models.entities import Profile

    if not raw_token:
        return None
    try:
        payload = decode_access_token(raw_token)
        user_id = payload.get("sub")
        if not user_id:
            return None
        return db.query(Profile).filter(Profile.id == user_id, Profile.is_active.is_(True)).first()
    except HTTPException:
        return None


def require_admin(user=Depends(get_current_user)):
    """Require an authenticated organizer/admin account (all queries MUST still filter by created_by)."""
    if not is_organizer_role(user.role):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Organizer access required.",
        )
    return user


def require_platform_admin(user=Depends(get_current_user)):
    """Strictly restrict platform-wide admin operations to authorized administrator accounts."""
    if not is_platform_admin_user(user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Platform administrator access required.",
        )
    return user


# ---------- OAuth CSRF State Tokens ----------
def create_oauth_state_token(purpose: str, user_id: str | None = None, expires_minutes: int = 10) -> str:
    """Create a signed, expiring CSRF state token for OAuth flows."""
    expire = datetime.now(timezone.utc) + timedelta(minutes=expires_minutes)
    payload = {
        "type": "oauth_state",
        "purpose": purpose,
        "sub": user_id or "anonymous",
        "nonce": secrets.token_urlsafe(12),
        "exp": expire,
        "iat": datetime.now(timezone.utc),
    }
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def verify_oauth_state_token(state: str | None, expected_purpose: str) -> dict:
    """Verify signed OAuth state token and return payload."""
    if not state:
        raise HTTPException(status_code=400, detail="Missing OAuth state parameter.")
    try:
        payload = jwt.decode(state, settings.SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=400, detail="OAuth session expired. Please try again.")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=400, detail="Invalid OAuth state parameter (possible CSRF).")
    if payload.get("type") != "oauth_state" or payload.get("purpose") != expected_purpose:
        raise HTTPException(status_code=400, detail="OAuth state mismatch.")
    return payload


# ---------- Short-Lived Signed Resource & Media URLs ----------
def sign_resource_token(resource_kind: str, resource_id: str, expires_in_seconds: int = 1800) -> tuple[str, int]:
    exp = int(time.time()) + expires_in_seconds
    payload = f"{resource_kind}:{resource_id}:{exp}".encode("utf-8")
    h = hmac.new(settings.SECRET_KEY.encode("utf-8"), payload, hashlib.sha256)
    return h.hexdigest(), exp


def verify_resource_token(resource_kind: str, resource_id: str, sig: str | None, exp: int | None) -> bool:
    if not sig or not exp:
        return False
    try:
        exp_int = int(exp)
    except (TypeError, ValueError):
        return False
    if int(time.time()) > exp_int:
        return False
    payload = f"{resource_kind}:{resource_id}:{exp_int}".encode("utf-8")
    h = hmac.new(settings.SECRET_KEY.encode("utf-8"), payload, hashlib.sha256)
    return hmac.compare_digest(h.hexdigest(), sig)


def sign_photo_token(photo_id: str, expires_in_seconds: int = 1800) -> tuple[str, int]:
    """Generate a short-lived HMAC-SHA256 signature for private photo access."""
    return sign_resource_token("photo", photo_id, expires_in_seconds)


def verify_photo_token(photo_id: str, sig: str | None, exp: int | None) -> bool:
    """Verify HMAC-SHA256 photo signature and expiration timestamp."""
    return verify_resource_token("photo", photo_id, sig, exp)


def build_signed_photo_url(photo_id: str, thumb: bool = False, download: bool = False, ttl: int = 1800) -> str:
    sig, exp = sign_photo_token(photo_id, ttl)
    if download:
        return f"/api/photos/{photo_id}/download?sig={sig}&exp={exp}"
    t_flag = "&thumb=true" if thumb else ""
    return f"/api/photos/{photo_id}/file?sig={sig}&exp={exp}{t_flag}"


def build_signed_qr_download_url(event_id: str, fmt: str = "png", ttl: int = 1800) -> str:
    sig, exp = sign_resource_token("qr", event_id, ttl)
    return f"/api/events/{event_id}/qr/download?format={fmt}&sig={sig}&exp={exp}"


# ---------- Event-Scoped Private Access Token ----------
def create_event_access_jwt(event_id: str, expires_minutes: int = 120) -> str:
    """Short-lived JWT strictly scoped to a single verified private event."""
    expire = datetime.now(timezone.utc) + timedelta(minutes=expires_minutes)
    payload = {
        "type": "event_access",
        "event_id": event_id,
        "exp": expire,
        "iat": datetime.now(timezone.utc),
    }
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def verify_event_access_jwt(token: str | None, expected_event_id: str) -> bool:
    """Verify that an event-scoped access token is valid and matches the exact event."""
    if not token:
        return False
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])
        return payload.get("type") == "event_access" and payload.get("event_id") == expected_event_id
    except Exception:
        return False


# ---------- Sliding-Window In-Memory Rate Limiter ----------
_rate_buckets: dict[str, deque[float]] = defaultdict(deque)


def check_rate_limit(key: str, max_requests: int = 40, window_seconds: int = 3600):
    now = time.time()
    bucket = _rate_buckets[key]
    cutoff = now - window_seconds
    while bucket and bucket[0] < cutoff:
        bucket.popleft()
    if len(bucket) >= max_requests:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Rate limit exceeded ({max_requests} requests per {window_seconds // 60} min). Please try again later.",
        )
    bucket.append(now)


# ---------- Security Audit Logging ----------
def log_audit_event(
    db: Session,
    action: str,
    summary: str,
    actor_id: str | None = None,
    event_id: str | None = None,
    ip_address: str | None = None,
):
    """Persist a non-sensitive audit entry (never store selfies, passwords, or embeddings)."""
    from app.models.entities import AuditLog
    try:
        db.add(AuditLog(
            actor_id=actor_id,
            event_id=event_id,
            action=action,
            summary=summary[:500],
            ip_address=ip_address,
        ))
        db.commit()
    except Exception:
        db.rollback()
