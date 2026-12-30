from datetime import datetime, date
from typing import Optional, List, Any
from pydantic import BaseModel, EmailStr, Field


# ---------- Auth ----------
class RegisterRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=255)
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=128)
    confirm_password: Optional[str] = None
    role: str = Field(default="customer", pattern="^(admin|organizer|customer)$")
    organization_name: Optional[str] = None
    invite_code: Optional[str] = None
    biometric_consent: bool = False


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class ProfileResponse(BaseModel):
    id: str
    full_name: str
    email: str
    role: str
    organization_id: Optional[str] = None
    organization_name: Optional[str] = None
    avatar_url: Optional[str] = None
    is_active: bool
    is_platform_admin: bool = False
    biometric_consent: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: ProfileResponse


class ProfileUpdateRequest(BaseModel):
    full_name: Optional[str] = Field(None, min_length=2, max_length=255)
    biometric_consent: Optional[bool] = None


class InviteCodeCreateRequest(BaseModel):
    label: Optional[str] = Field(None, max_length=255)
    role: str = Field(default="admin", pattern="^(admin|organizer)$")
    max_uses: int = Field(default=1, ge=1, le=500)
    expires_at: Optional[datetime] = None


class InviteCodeResponse(BaseModel):
    id: str
    code_prefix: str
    label: Optional[str] = None
    role: str
    max_uses: int
    used_count: int
    expires_at: Optional[datetime] = None
    is_revoked: bool
    created_at: datetime
    plaintext_code: Optional[str] = None  # Returned ONLY at creation time


# ---------- Events ----------
class EventCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=255)
    description: Optional[str] = None
    location: Optional[str] = None
    category: Optional[str] = "College Fest"
    event_date: Optional[date] = None
    start_date: Optional[datetime] = None
    end_date: Optional[datetime] = None
    access_type: str = Field(default="public", pattern="^(public|private)$")
    visibility: str = Field(default="published", pattern="^(draft|published|archived)$")
    passcode: Optional[str] = None
    expires_at: Optional[datetime] = None
    allow_downloads: bool = True
    allowed_email_domain: Optional[str] = None
    max_searches_per_ip: int = Field(default=40, ge=1, le=500)
    retention_days: int = Field(default=30, ge=1, le=3650)
    biometric_retention_days: int = Field(default=30, ge=1, le=3650)


class EventUpdateRequest(BaseModel):
    name: Optional[str] = Field(None, min_length=2, max_length=255)
    description: Optional[str] = None
    location: Optional[str] = None
    category: Optional[str] = None
    event_date: Optional[date] = None
    start_date: Optional[datetime] = None
    end_date: Optional[datetime] = None
    access_type: Optional[str] = Field(None, pattern="^(public|private)$")
    visibility: Optional[str] = Field(None, pattern="^(draft|published|archived)$")
    is_active: Optional[bool] = None
    passcode: Optional[str] = None
    expires_at: Optional[datetime] = None
    allow_downloads: Optional[bool] = None
    allowed_email_domain: Optional[str] = None
    max_searches_per_ip: Optional[int] = Field(None, ge=1, le=500)
    retention_days: Optional[int] = Field(None, ge=1, le=3650)
    biometric_retention_days: Optional[int] = Field(None, ge=1, le=3650)


class EventResponse(BaseModel):
    id: str
    event_code: str
    name: str
    description: Optional[str] = None
    location: Optional[str] = None
    category: Optional[str] = None
    cover_image_url: Optional[str] = None
    event_date: Optional[date] = None
    start_date: Optional[datetime] = None
    end_date: Optional[datetime] = None
    access_type: str
    visibility: str
    is_active: bool
    has_passcode: bool = False
    expires_at: Optional[datetime] = None
    allow_downloads: bool = True
    allowed_email_domain: Optional[str] = None
    max_searches_per_ip: int = 40
    retention_days: int = 30
    biometric_retention_days: int = 30
    photo_count: int = 0
    processed_count: int = 0
    face_count: int = 0
    search_count: int = 0
    qr_token: Optional[str] = None
    qr_active: Optional[bool] = None
    qr_url: Optional[str] = None
    created_at: datetime
    updated_at: datetime


# ---------- Photos ----------
class PhotographResponse(BaseModel):
    id: str
    event_id: str
    original_filename: str
    image_url: str
    thumbnail_url: str
    mime_type: str
    file_size_bytes: int
    width: Optional[int] = None
    height: Optional[int] = None
    source: str
    processing_status: str
    processing_error: Optional[str] = None
    face_count: int
    processing_time_ms: Optional[float] = None
    blur_score: Optional[float] = None
    is_near_duplicate: bool = False
    duplicate_of_photo_id: Optional[str] = None
    quality_warnings: Optional[List[str]] = None
    created_at: datetime


class FaceResponse(BaseModel):
    id: str
    photograph_id: str
    bbox_x: int
    bbox_y: int
    bbox_w: int
    bbox_h: int
    confidence: float
    blur_score: Optional[float] = None
    quality_score: Optional[float] = None
    cluster_id: Optional[int] = None
    label: Optional[str] = None


# ---------- QR ----------
class QRResponse(BaseModel):
    event_id: str
    event_name: str
    event_code: str
    token: str
    event_url: str
    is_active: bool
    scan_count: int
    qr_image_url: str
    created_at: datetime


class QRStatusUpdateRequest(BaseModel):
    is_active: bool


# ---------- Face Search ----------
class SearchResultItem(BaseModel):
    rank: int
    photograph_id: str
    original_filename: str
    image_url: str
    thumbnail_url: str
    cosine_similarity: float
    cosine_distance: float
    width: Optional[int] = None
    height: Optional[int] = None
    face_count: int
    detected_face_id: Optional[str] = None
    download_url: Optional[str] = None


class FaceSearchResponse(BaseModel):
    id: str
    event_id: str
    event_name: Optional[str] = None
    status: str
    model_name: Optional[str] = None
    model_version: Optional[str] = None
    knn_k: int
    similarity_threshold: float
    total_candidates: int
    matched_count: int
    latency_ms: Optional[float] = None
    error_message: Optional[str] = None
    selfie_deleted: bool
    selfie_warnings: List[str] = []
    allow_downloads: bool = True
    created_at: datetime
    results: List[SearchResultItem] = []


# ---------- DMML ----------
class EvaluationRunRequest(BaseModel):
    event_id: Optional[str] = None
    dataset_name: str = "Labeled Event Faces"
    threshold: float = Field(default=0.55, ge=0.0, le=1.0)
    notes: Optional[str] = None


class GenericMessage(BaseModel):
    message: str
    detail: Optional[Any] = None
