import re
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import (
    hash_password,
    verify_password,
    create_access_token,
    get_current_user,
    require_admin,
)
from app.database.session import get_db
from app.models.entities import Profile, Organization, FaceSearch, Notification, utcnow
from app.schemas.schemas import (
    RegisterRequest,
    LoginRequest,
    AuthResponse,
    ProfileResponse,
    ProfileUpdateRequest,
    GenericMessage,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])
settings = get_settings()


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
        biometric_consent=user.biometric_consent,
        created_at=user.created_at,
    )


@router.get("/admin-bootstrap-status")
def admin_bootstrap_status(db: Session = Depends(get_db)):
    has_admin = db.query(Profile).filter(Profile.role == "admin").count() > 0
    return {
        "has_admin": has_admin,
        "invite_code_required": has_admin,
    }


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    if payload.confirm_password is not None and payload.password != payload.confirm_password:
        raise HTTPException(status_code=400, detail="Passwords do not match.")

    existing = db.query(Profile).filter(Profile.email == payload.email.lower()).first()
    if existing:
        raise HTTPException(status_code=409, detail="An account with this email already exists.")

    # Controlled admin registration: allow first-run bootstrap OR require valid ADMIN_INVITE_CODE
    org_id = None
    if payload.role == "admin":
        existing_admins = db.query(Profile).filter(Profile.role == "admin").count()
        if existing_admins > 0:
            if not payload.invite_code or payload.invite_code.strip() != settings.ADMIN_INVITE_CODE:
                raise HTTPException(
                    status_code=403,
                    detail="Valid organizer invite code is required to register an administrator account.",
                )
        if payload.organization_name and payload.organization_name.strip():
            org_name = payload.organization_name.strip()
            slug = _slugify(org_name)
            org = db.query(Organization).filter(Organization.slug == slug).first()
            if not org:
                org = Organization(name=org_name, slug=slug)
                db.add(org)
                db.flush()
            org_id = org.id

    user = Profile(
        full_name=payload.full_name.strip(),
        email=payload.email.lower(),
        password_hash=hash_password(payload.password),
        role=payload.role,
        organization_id=org_id,
        biometric_consent=payload.biometric_consent,
        biometric_consent_at=utcnow() if payload.biometric_consent else None,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token = create_access_token(user.id, user.role, user.email)
    return AuthResponse(access_token=token, user=_to_profile_response(user, db))


@router.post("/login", response_model=AuthResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(Profile).filter(Profile.email == payload.email.lower()).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="This account has been deactivated.")

    token = create_access_token(user.id, user.role, user.email)
    return AuthResponse(access_token=token, user=_to_profile_response(user, db))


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


@router.get("/users", dependencies=[Depends(require_admin)])
def list_users(db: Session = Depends(get_db)):
    users = db.query(Profile).order_by(Profile.created_at.desc()).all()
    return [_to_profile_response(u, db) for u in users]


@router.get("/notifications")
def list_notifications(user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    items = (
        db.query(Notification)
        .filter((Notification.profile_id == user.id) | (Notification.profile_id.is_(None)))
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
    n = db.query(Notification).filter(Notification.id == notif_id).first()
    if not n:
        raise HTTPException(status_code=404, detail="Notification not found.")
    n.is_read = True
    db.commit()
    return {"message": "Marked as read."}
