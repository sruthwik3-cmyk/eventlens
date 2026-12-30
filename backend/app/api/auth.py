import hashlib
import re
import secrets
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlencode
import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import (
    hash_password,
    verify_password,
    create_access_token,
    get_current_user,
    require_platform_admin,
    is_platform_admin_user,
    is_organizer_role,
    create_oauth_state_token,
    verify_oauth_state_token,
    log_audit_event,
)
from app.database.session import get_db
from app.models.entities import (
    Profile,
    Organization,
    Event,
    Photograph,
    GoogleDriveConnection,
    FaceSearch,
    Notification,
    InviteCode,
    AuditLog,
    utcnow,
)
from app.schemas.schemas import (
    RegisterRequest,
    LoginRequest,
    AuthResponse,
    ProfileResponse,
    ProfileUpdateRequest,
    InviteCodeCreateRequest,
    InviteCodeResponse,
    GenericMessage,
)
from app.services.supabase_service import delete_photo_from_supabase

router = APIRouter(prefix="/auth", tags=["Authentication"])
settings = get_settings()


def _hash_invite_code(code: str) -> str:
    return hashlib.sha256(code.strip().upper().encode("utf-8")).hexdigest()


def _slugify(name: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    return slug or "organization"


def _to_profile_response(user: Profile, db: Session) -> ProfileResponse:
    org_name = None
    if user.organization_id:
        org = db.query(Organization).filter(Organization.id == user.organization_id).first()
        if org:
            org_name = org.name
    return ProfileResponse(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        role=user.role,
        organization_id=user.organization_id,
        organization_name=org_name,
        avatar_url=user.avatar_url,
        is_active=user.is_active,
        is_platform_admin=is_platform_admin_user(user),
        biometric_consent=user.biometric_consent,
        created_at=user.created_at,
    )


@router.get("/admin-bootstrap-status")
def admin_bootstrap_status(db: Session = Depends(get_db)):
    has_admin = db.query(Profile).filter(Profile.role.in_(["admin", "organizer", "superadmin"])).count() > 0
    return {
        "has_admin": has_admin,
        "invite_code_required": bool(settings.REQUIRE_INVITE_CODE and has_admin),
    }


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, request: Request, db: Session = Depends(get_db)):
    if payload.confirm_password is not None and payload.password != payload.confirm_password:
        raise HTTPException(status_code=400, detail="Passwords do not match.")

    email_norm = payload.email.lower().strip()
    existing = db.query(Profile).filter(Profile.email == email_norm).first()
    if existing:
        raise HTTPException(status_code=409, detail="An account with this email already exists.")

    effective_role = payload.role
    if effective_role == "organizer":
        # Preserve backward-compatible role value used by existing DB queries/UI
        effective_role = "admin"

    used_invite: InviteCode | None = None
    if is_organizer_role(effective_role):
        has_existing_org = db.query(Profile).filter(Profile.role.in_(["admin", "organizer", "superadmin"])).count() > 0
        raw_code = (payload.invite_code or "").strip()
        if settings.REQUIRE_INVITE_CODE and has_existing_org and not raw_code:
            raise HTTPException(status_code=403, detail="An administrator invitation code is required to register as an organizer.")
        if raw_code:
            code_hash = _hash_invite_code(raw_code)
            inv = db.query(InviteCode).filter(InviteCode.code_hash == code_hash).first()
            if not inv or inv.is_revoked:
                raise HTTPException(status_code=403, detail="Invalid or revoked invitation code.")
            if inv.expires_at:
                exp = inv.expires_at if inv.expires_at.tzinfo else inv.expires_at.replace(tzinfo=timezone.utc)
                if datetime.now(timezone.utc) > exp:
                    raise HTTPException(status_code=403, detail="This invitation code has expired.")
            if inv.used_count >= inv.max_uses:
                raise HTTPException(status_code=403, detail="This invitation code has reached its usage limit.")
            used_invite = inv

    org_id = None
    if is_organizer_role(effective_role) and payload.organization_name and payload.organization_name.strip():
        org_name = payload.organization_name.strip()
        # Scope org slug cleanly per registration so distinct organizers don't accidentally share org records
        base_slug = _slugify(org_name)
        slug = f"{base_slug}-{secrets.token_hex(3)}"
        org = Organization(name=org_name, slug=slug)
        db.add(org)
        db.flush()
        org_id = org.id

    is_plat_admin = email_norm in settings.platform_admin_emails_list

    user = Profile(
        full_name=payload.full_name.strip(),
        email=email_norm,
        password_hash=hash_password(payload.password),
        role=effective_role,
        organization_id=org_id,
        is_platform_admin=is_plat_admin,
        biometric_consent=payload.biometric_consent,
        biometric_consent_at=utcnow() if payload.biometric_consent else None,
    )
    db.add(user)
    if used_invite:
        used_invite.used_count += 1
    db.commit()
    db.refresh(user)

    log_audit_event(
        db,
        action="ACCOUNT_REGISTERED",
        summary=f"Registered {user.role} account ({user.email})" + (" via invite code" if used_invite else ""),
        actor_id=user.id,
        ip_address=request.client.host if request.client else None,
    )

    token = create_access_token(user.id, user.role, user.email)
    return AuthResponse(access_token=token, user=_to_profile_response(user, db))


@router.post("/login", response_model=AuthResponse)
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    user = db.query(Profile).filter(Profile.email == payload.email.lower().strip()).first()
    if not user or not verify_password(payload.password, user.password_hash):
        log_audit_event(
            db,
            action="LOGIN_FAILED",
            summary=f"Failed login attempt for {payload.email.lower().strip()}",
            ip_address=request.client.host if request.client else None,
        )
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="This account has been deactivated.")

    # Sync env-configured platform admin privilege cleanly on sign-in
    if user.email.lower() in settings.platform_admin_emails_list and not user.is_platform_admin:
        user.is_platform_admin = True
        db.commit()

    log_audit_event(
        db,
        action="LOGIN_SUCCESS",
        summary=f"User signed in ({user.email})",
        actor_id=user.id,
        ip_address=request.client.host if request.client else None,
    )

    token = create_access_token(user.id, user.role, user.email)
    return AuthResponse(access_token=token, user=_to_profile_response(user, db))


@router.post("/logout", response_model=GenericMessage)
def logout(request: Request, user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    log_audit_event(
        db,
        action="LOGOUT",
        summary=f"User signed out ({user.email})",
        actor_id=user.id,
        ip_address=request.client.host if request.client else None,
    )
    return GenericMessage(message="Signed out successfully.")


@router.get("/profile", response_model=ProfileResponse)
def get_profile(user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    return _to_profile_response(user, db)


@router.put("/profile", response_model=ProfileResponse)
def update_profile(
    payload: ProfileUpdateRequest,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.full_name is not None:
        user.full_name = payload.full_name.strip()
    if payload.biometric_consent is not None:
        user.biometric_consent = payload.biometric_consent
        user.biometric_consent_at = utcnow() if payload.biometric_consent else None
    db.commit()
    db.refresh(user)
    return _to_profile_response(user, db)


@router.delete("/my-search-history", response_model=GenericMessage)
def delete_my_search_history(user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    deleted = db.query(FaceSearch).filter(FaceSearch.customer_id == user.id).delete()
    db.commit()
    return GenericMessage(message=f"Deleted {deleted} search record(s) from your history.")


@router.delete("/account", response_model=GenericMessage)
def delete_my_account(
    request: Request,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Permanently delete the authenticated account and all owned events, photos, embeddings, and Drive connections."""
    my_events = db.query(Event).filter(Event.created_by == user.id).all()
    photo_count = 0
    for ev in my_events:
        photos = db.query(Photograph).filter(Photograph.event_id == ev.id).all()
        for p in photos:
            delete_photo_from_supabase(p.storage_path, p.thumbnail_path)
            photo_count += 1
        if ev.cover_image_path:
            delete_photo_from_supabase(ev.cover_image_path, None)
        db.delete(ev)
    db.flush()

    # Clear Drive OAuth tokens explicitly
    db.query(GoogleDriveConnection).filter(GoogleDriveConnection.profile_id == user.id).delete()
    email = user.email
    uid = user.id
    db.delete(user)
    db.commit()

    log_audit_event(
        db,
        action="ACCOUNT_DELETED",
        summary=f"Deleted account ({email}), {len(my_events)} event(s), and {photo_count} photo(s) + embeddings.",
        actor_id=None,
        ip_address=request.client.host if request.client else None,
    )
    return GenericMessage(
        message=f"Account deleted along with {len(my_events)} event(s), {photo_count} photograph(s), and all biometric embeddings."
    )


@router.get("/users", dependencies=[Depends(require_platform_admin)])
def list_users(db: Session = Depends(get_db)):
    users = db.query(Profile).order_by(Profile.created_at.desc()).all()
    return [_to_profile_response(u, db) for u in users]


@router.get("/audit-logs/platform", dependencies=[Depends(require_platform_admin)])
def list_platform_audit_logs(
    action: str | None = Query(default=None),
    limit: int = Query(default=200, ge=1, le=500),
    db: Session = Depends(get_db),
):
    """Platform-wide audit log viewer restricted strictly to authorized administrators."""
    q = db.query(AuditLog)
    if action:
        q = q.filter(AuditLog.action == action.strip().upper())
    logs = q.order_by(AuditLog.created_at.desc()).limit(limit).all()
    return [
        {
            "id": l.id,
            "actor_id": l.actor_id,
            "event_id": l.event_id,
            "action": l.action,
            "summary": l.summary,
            "ip_address": l.ip_address,
            "created_at": l.created_at,
        }
        for l in logs
    ]


# ---------- Invitation Codes (Platform Administrator Only) ----------
@router.post("/invite-codes", response_model=InviteCodeResponse, status_code=status.HTTP_201_CREATED)
def create_invite_code(
    payload: InviteCodeCreateRequest,
    request: Request,
    admin_user: Profile = Depends(require_platform_admin),
    db: Session = Depends(get_db),
):
    raw_code = f"EL-{secrets.token_hex(4).upper()}-{secrets.token_hex(4).upper()}"
    inv = InviteCode(
        code_hash=_hash_invite_code(raw_code),
        code_prefix=raw_code[:7],
        label=payload.label.strip() if payload.label else None,
        role=payload.role,
        max_uses=payload.max_uses,
        expires_at=payload.expires_at,
        created_by=admin_user.id,
    )
    db.add(inv)
    db.commit()
    db.refresh(inv)
    log_audit_event(
        db,
        action="INVITE_CODE_CREATED",
        summary=f"Created invite code {inv.code_prefix}... (max_uses={inv.max_uses})",
        actor_id=admin_user.id,
        ip_address=request.client.host if request.client else None,
    )
    return InviteCodeResponse(
        id=inv.id,
        code_prefix=inv.code_prefix,
        label=inv.label,
        role=inv.role,
        max_uses=inv.max_uses,
        used_count=inv.used_count,
        expires_at=inv.expires_at,
        is_revoked=inv.is_revoked,
        created_at=inv.created_at,
        plaintext_code=raw_code,
    )


@router.get("/invite-codes", response_model=list[InviteCodeResponse], dependencies=[Depends(require_platform_admin)])
def list_invite_codes(db: Session = Depends(get_db)):
    codes = db.query(InviteCode).order_by(InviteCode.created_at.desc()).all()
    return [
        InviteCodeResponse(
            id=c.id,
            code_prefix=c.code_prefix,
            label=c.label,
            role=c.role,
            max_uses=c.max_uses,
            used_count=c.used_count,
            expires_at=c.expires_at,
            is_revoked=c.is_revoked,
            created_at=c.created_at,
            plaintext_code=None,
        )
        for c in codes
    ]


@router.delete("/invite-codes/{code_id}", response_model=GenericMessage)
def revoke_invite_code(
    code_id: str,
    request: Request,
    admin_user: Profile = Depends(require_platform_admin),
    db: Session = Depends(get_db),
):
    inv = db.query(InviteCode).filter(InviteCode.id == code_id).first()
    if not inv:
        raise HTTPException(status_code=404, detail="Invitation code not found.")
    inv.is_revoked = True
    db.commit()
    log_audit_event(
        db,
        action="INVITE_CODE_REVOKED",
        summary=f"Revoked invite code {inv.code_prefix}...",
        actor_id=admin_user.id,
        ip_address=request.client.host if request.client else None,
    )
    return GenericMessage(message=f"Invitation code {inv.code_prefix}... revoked.")


@router.get("/notifications")
def list_notifications(user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    items = (
        db.query(Notification)
        .filter(Notification.profile_id == user.id)
        .order_by(Notification.created_at.desc())
        .limit(30)
        .all()
    )
    return [
        {
            "id": n.id,
            "event_id": n.event_id,
            "title": n.title,
            "message": n.message,
            "level": n.level,
            "is_read": n.is_read,
            "created_at": n.created_at,
        }
        for n in items
    ]


@router.patch("/notifications/{notif_id}/read")
def mark_notification_read(
    notif_id: str,
    user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    n = db.query(Notification).filter(Notification.id == notif_id, Notification.profile_id == user.id).first()
    if not n:
        raise HTTPException(status_code=404, detail="Notification not found.")
    n.is_read = True
    db.commit()
    return {"message": "Marked as read."}


# ---------- Continue with Google (OAuth 2.0) for Organizers ----------
GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v3/userinfo"


@router.get("/google/start")
def google_login_start():
    if not settings.google_drive_configured:
        raise HTTPException(
            status_code=503,
            detail="Google Sign-In is not configured. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to environment variables.",
        )
    redirect_uri = settings.effective_google_login_redirect_uri
    state_token = create_oauth_state_token(purpose="google_login")
    params = {
        "client_id": settings.GOOGLE_CLIENT_ID,
        "redirect_uri": redirect_uri,
        "response_type": "code",
        "scope": "openid email profile",
        "access_type": "online",
        "prompt": "select_account",
        "state": state_token,
    }
    return {
        "auth_url": f"{GOOGLE_AUTH_URL}?{urlencode(params)}",
        "redirect_uri": redirect_uri,
    }


@router.get("/google/callback")
async def google_login_callback(
    request: Request,
    code: str | None = Query(default=None),
    state: str | None = Query(default=None),
    error: str | None = Query(default=None),
    db: Session = Depends(get_db),
):
    fe_login = f"{settings.FRONTEND_BASE_URL.rstrip('/')}/admin/login"
    if error or not code:
        msg = error or "Google authorization was cancelled."
        return RedirectResponse(url=f"{fe_login}?{urlencode({'google_error': msg})}")

    try:
        verify_oauth_state_token(state, expected_purpose="google_login")
    except HTTPException as exc:
        return RedirectResponse(url=f"{fe_login}?{urlencode({'google_error': exc.detail})}")

    redirect_uri = settings.effective_google_login_redirect_uri
    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            tok_resp = await client.post(
                GOOGLE_TOKEN_URL,
                data={
                    "code": code,
                    "client_id": settings.GOOGLE_CLIENT_ID,
                    "client_secret": settings.GOOGLE_CLIENT_SECRET,
                    "redirect_uri": redirect_uri,
                    "grant_type": "authorization_code",
                },
            )
            if tok_resp.status_code != 200:
                err_desc = "Google token exchange failed. Verify Authorized Redirect URI matches exactly."
                try:
                    g_err = tok_resp.json().get("error")
                    if g_err == "redirect_uri_mismatch":
                        err_desc = f"Redirect URI mismatch. Register '{redirect_uri}' in Google Cloud Console."
                    elif g_err == "invalid_grant":
                        err_desc = "Authorization code expired or already used. Please try signing in again."
                except Exception:
                    pass
                return RedirectResponse(url=f"{fe_login}?{urlencode({'google_error': err_desc})}")
            access_token = tok_resp.json()["access_token"]

            info_resp = await client.get(
                GOOGLE_USERINFO_URL,
                headers={"Authorization": f"Bearer {access_token}"},
            )
            if info_resp.status_code != 200:
                return RedirectResponse(
                    url=f"{fe_login}?{urlencode({'google_error': 'Could not read your Google profile.'})}"
                )
            info = info_resp.json()
    except Exception:
        return RedirectResponse(
            url=f"{fe_login}?{urlencode({'google_error': 'Network error while contacting Google.'})}"
        )

    email = (info.get("email") or "").strip().lower()
    if not email or not info.get("email_verified", False):
        return RedirectResponse(
            url=f"{fe_login}?{urlencode({'google_error': 'Your Google email must be verified to sign in.'})}"
        )

    user = db.query(Profile).filter(Profile.email == email).first()
    if user:
        if not user.is_active:
            return RedirectResponse(
                url=f"{fe_login}?{urlencode({'google_error': 'This organizer account is deactivated.'})}"
            )
        # Ensure existing organizer profile stays mapped cleanly without creating duplicates
        if not is_organizer_role(user.role):
            return RedirectResponse(
                url=f"{fe_login}?{urlencode({'google_error': 'This Google account is already registered as a student/attendee account.'})}"
            )
        user.email_verified = True
        if info.get("picture") and not user.avatar_url:
            user.avatar_url = info.get("picture")
        if email in settings.platform_admin_emails_list and not user.is_platform_admin:
            user.is_platform_admin = True
        db.commit()
    else:
        if settings.REQUIRE_INVITE_CODE:
            return RedirectResponse(
                url=f"{fe_login}?{urlencode({'google_error': 'No organizer account found for this Google email. Please register with an invitation code first.'})}"
            )
        user = Profile(
            full_name=info.get("name") or email.split("@")[0],
            email=email,
            password_hash=hash_password(secrets.token_urlsafe(32)),
            role="admin",
            avatar_url=info.get("picture"),
            is_platform_admin=(email in settings.platform_admin_emails_list),
            email_verified=True,
            is_active=True,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        log_audit_event(
            db,
            action="GOOGLE_ORGANIZER_CREATED",
            summary=f"Created new organizer account via Google OAuth ({user.email})",
            actor_id=user.id,
            ip_address=request.client.host if request.client else None,
        )

    jwt_token = create_access_token(user.id, user.role, user.email)
    log_audit_event(
        db,
        action="GOOGLE_LOGIN_SUCCESS",
        summary=f"Organizer signed in with Google ({user.email})",
        actor_id=user.id,
        ip_address=request.client.host if request.client else None,
    )
    # Deliver token via URL fragment (#) so it is NOT sent to server logs or HTTP referers
    return RedirectResponse(url=f"{fe_login}#{urlencode({'google_token': jwt_token})}")
