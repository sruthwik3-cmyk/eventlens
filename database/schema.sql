-- ============================================================
-- EventLens PostgreSQL + pgvector Production Schema
-- Matches SQLAlchemy models in backend/app/models/entities.py
-- ============================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS vector;

-- 1. Organizations
CREATE TABLE IF NOT EXISTS organizations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(255) NOT NULL,
    slug VARCHAR(255) UNIQUE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Profiles (Admin & Customer users)
CREATE TABLE IF NOT EXISTS profiles (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID REFERENCES organizations(id) ON DELETE SET NULL,
    full_name VARCHAR(255) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role VARCHAR(32) NOT NULL CHECK (role IN ('admin', 'organizer', 'superadmin', 'customer')),
    avatar_url TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    is_platform_admin BOOLEAN NOT NULL DEFAULT FALSE,
    email_verified BOOLEAN NOT NULL DEFAULT FALSE,
    biometric_consent BOOLEAN NOT NULL DEFAULT FALSE,
    biometric_consent_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profiles_email ON profiles(email);
CREATE INDEX IF NOT EXISTS idx_profiles_role ON profiles(role);

-- 3. Events
CREATE TABLE IF NOT EXISTS events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    event_code VARCHAR(64) UNIQUE NOT NULL,
    organization_id UUID REFERENCES organizations(id) ON DELETE SET NULL,
    created_by UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    location VARCHAR(255),
    category VARCHAR(100),
    cover_image_path TEXT,
    event_date DATE,
    start_date TIMESTAMPTZ,
    end_date TIMESTAMPTZ,
    access_type VARCHAR(32) NOT NULL DEFAULT 'public' CHECK (access_type IN ('public', 'private')),
    visibility VARCHAR(32) NOT NULL DEFAULT 'published' CHECK (visibility IN ('draft', 'published', 'archived')),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    access_passcode_hash TEXT,
    expires_at TIMESTAMPTZ,
    allow_downloads BOOLEAN NOT NULL DEFAULT TRUE,
    allowed_email_domain VARCHAR(128),
    max_searches_per_ip INTEGER NOT NULL DEFAULT 40,
    retention_days INTEGER NOT NULL DEFAULT 30,
    biometric_retention_days INTEGER NOT NULL DEFAULT 30,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_events_code ON events(event_code);
CREATE INDEX IF NOT EXISTS idx_events_created_by ON events(created_by);

-- 4. Event Members (for private events / authorized attendees)
CREATE TABLE IF NOT EXISTS event_members (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    profile_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    role VARCHAR(32) NOT NULL DEFAULT 'attendee' CHECK (role IN ('organizer', 'photographer', 'attendee')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (event_id, profile_id)
);

-- 5. Event Access Tokens (used for QR codes)
CREATE TABLE IF NOT EXISTS event_access_tokens (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    token VARCHAR(128) UNIQUE NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    scan_count INTEGER NOT NULL DEFAULT 0,
    expires_at TIMESTAMPTZ,
    created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_event_tokens_token ON event_access_tokens(token);

-- 6. Photographs
CREATE TABLE IF NOT EXISTS photographs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    uploaded_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
    original_filename VARCHAR(512) NOT NULL,
    storage_path TEXT NOT NULL,
    thumbnail_path TEXT,
    mime_type VARCHAR(100) NOT NULL,
    file_size_bytes BIGINT NOT NULL DEFAULT 0,
    width INTEGER,
    height INTEGER,
    sha256_hash VARCHAR(64),
    perceptual_hash VARCHAR(32),
    is_near_duplicate BOOLEAN NOT NULL DEFAULT FALSE,
    duplicate_of_photo_id UUID,
    quality_warnings JSONB,
    source VARCHAR(32) NOT NULL DEFAULT 'upload' CHECK (source IN ('upload', 'google_drive', 'zip')),
    drive_file_id VARCHAR(255),
    processing_status VARCHAR(32) NOT NULL DEFAULT 'pending' CHECK (processing_status IN ('pending', 'processing', 'completed', 'no_faces', 'failed')),
    processing_error TEXT,
    face_count INTEGER NOT NULL DEFAULT 0,
    processing_time_ms FLOAT,
    blur_score FLOAT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_photos_event ON photographs(event_id);
CREATE INDEX IF NOT EXISTS idx_photos_status ON photographs(processing_status);
CREATE INDEX IF NOT EXISTS idx_photos_sha256 ON photographs(event_id, sha256_hash);

-- 7. Detected Faces
CREATE TABLE IF NOT EXISTS detected_faces (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    photograph_id UUID NOT NULL REFERENCES photographs(id) ON DELETE CASCADE,
    event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    bbox_x INTEGER NOT NULL,
    bbox_y INTEGER NOT NULL,
    bbox_w INTEGER NOT NULL,
    bbox_h INTEGER NOT NULL,
    confidence FLOAT NOT NULL DEFAULT 1.0,
    blur_score FLOAT,
    quality_score FLOAT,
    cluster_id INTEGER,
    label VARCHAR(255),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_faces_photo ON detected_faces(photograph_id);
CREATE INDEX IF NOT EXISTS idx_faces_event ON detected_faces(event_id);

-- 8. Facial Embeddings (pgvector column for high-scale cosine search)
CREATE TABLE IF NOT EXISTS facial_embeddings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    detected_face_id UUID UNIQUE NOT NULL REFERENCES detected_faces(id) ON DELETE CASCADE,
    event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    model_name VARCHAR(128) NOT NULL,
    model_version VARCHAR(64) NOT NULL,
    embedding_dim INTEGER NOT NULL,
    embedding_vector vector(512),
    embedding_json JSONB,
    is_l2_normalized BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_embeddings_event ON facial_embeddings(event_id);
-- Create HNSW cosine index when populated with fixed-dim vectors:
-- CREATE INDEX IF NOT EXISTS idx_embeddings_hnsw ON facial_embeddings USING hnsw (embedding_vector vector_cosine_ops);

-- 9. Face Searches
CREATE TABLE IF NOT EXISTS face_searches (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    customer_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
    model_name VARCHAR(128),
    model_version VARCHAR(64),
    knn_k INTEGER NOT NULL DEFAULT 20,
    similarity_threshold FLOAT NOT NULL DEFAULT 0.55,
    total_candidates INTEGER NOT NULL DEFAULT 0,
    matched_count INTEGER NOT NULL DEFAULT 0,
    latency_ms FLOAT,
    error_message TEXT,
    consent_given BOOLEAN NOT NULL DEFAULT FALSE,
    selfie_deleted BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_searches_event ON face_searches(event_id);
CREATE INDEX IF NOT EXISTS idx_searches_customer ON face_searches(customer_id);

-- 10. Face Search Results
CREATE TABLE IF NOT EXISTS face_search_results (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    search_id UUID NOT NULL REFERENCES face_searches(id) ON DELETE CASCADE,
    photograph_id UUID NOT NULL REFERENCES photographs(id) ON DELETE CASCADE,
    detected_face_id UUID REFERENCES detected_faces(id) ON DELETE SET NULL,
    cosine_similarity FLOAT NOT NULL,
    cosine_distance FLOAT NOT NULL,
    rank INTEGER NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (search_id, photograph_id)
);

-- 11. Processing Jobs
CREATE TABLE IF NOT EXISTS processing_jobs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    event_id UUID REFERENCES events(id) ON DELETE CASCADE,
    job_type VARCHAR(64) NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'queued',
    total_items INTEGER NOT NULL DEFAULT 0,
    processed_items INTEGER NOT NULL DEFAULT 0,
    failed_items INTEGER NOT NULL DEFAULT 0,
    message TEXT,
    created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. Google Drive Connections
CREATE TABLE IF NOT EXISTS google_drive_connections (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    profile_id UUID UNIQUE NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    google_email VARCHAR(255),
    access_token TEXT,
    refresh_token TEXT,
    token_expires_at TIMESTAMPTZ,
    scopes TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. Google Drive Imports
CREATE TABLE IF NOT EXISTS google_drive_imports (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    connection_id UUID REFERENCES google_drive_connections(id) ON DELETE SET NULL,
    folder_id VARCHAR(255) NOT NULL,
    folder_name VARCHAR(512),
    status VARCHAR(32) NOT NULL DEFAULT 'pending',
    total_files INTEGER NOT NULL DEFAULT 0,
    imported_files INTEGER NOT NULL DEFAULT 0,
    skipped_duplicates INTEGER NOT NULL DEFAULT 0,
    failed_files INTEGER NOT NULL DEFAULT 0,
    error_log JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 14. Model Evaluations
CREATE TABLE IF NOT EXISTS model_evaluations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    event_id UUID REFERENCES events(id) ON DELETE SET NULL,
    model_name VARCHAR(128) NOT NULL,
    model_version VARCHAR(64) NOT NULL,
    dataset_name VARCHAR(255) NOT NULL,
    sample_count INTEGER NOT NULL DEFAULT 0,
    threshold FLOAT NOT NULL,
    precision_score FLOAT,
    recall_score FLOAT,
    f1_score FLOAT,
    fmr FLOAT,
    fnmr FLOAT,
    avg_latency_ms FLOAT,
    confusion_matrix_json JSONB,
    threshold_curve_json JSONB,
    notes TEXT,
    created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 15. Notifications
CREATE TABLE IF NOT EXISTS notifications (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    profile_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
    event_id UUID REFERENCES events(id) ON DELETE SET NULL,
    title VARCHAR(255) NOT NULL,
    message TEXT NOT NULL,
    level VARCHAR(32) NOT NULL DEFAULT 'info',
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_profile ON notifications(profile_id);

-- 16. Audit Logs (security trail for organizer & system actions; no biometrics/secrets)
CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    actor_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
    event_id UUID REFERENCES events(id) ON DELETE SET NULL,
    action VARCHAR(64) NOT NULL,
    summary TEXT NOT NULL,
    ip_address VARCHAR(64),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON audit_logs(actor_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_event ON audit_logs(event_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action);

-- 17. Match Feedback (student-reported incorrect matches; no selfie/embedding stored)
CREATE TABLE IF NOT EXISTS match_feedback (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    search_id UUID NOT NULL REFERENCES face_searches(id) ON DELETE CASCADE,
    event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    photograph_id UUID NOT NULL REFERENCES photographs(id) ON DELETE CASCADE,
    reason VARCHAR(255) NOT NULL DEFAULT 'Not me in this photo',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_match_feedback_search ON match_feedback(search_id);
CREATE INDEX IF NOT EXISTS idx_match_feedback_event ON match_feedback(event_id);

-- 18. Invitation Codes (admin-issued organizer onboarding codes; hashed at rest)
CREATE TABLE IF NOT EXISTS invite_codes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    code_hash VARCHAR(64) UNIQUE NOT NULL,
    code_prefix VARCHAR(16) NOT NULL,
    label VARCHAR(255),
    role VARCHAR(32) NOT NULL DEFAULT 'admin',
    max_uses INTEGER NOT NULL DEFAULT 1,
    used_count INTEGER NOT NULL DEFAULT 0,
    expires_at TIMESTAMPTZ,
    is_revoked BOOLEAN NOT NULL DEFAULT FALSE,
    created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_invite_codes_hash ON invite_codes(code_hash);

-- ============================================================
-- ROW LEVEL SECURITY (RLS) POLICIES — STRICT ORGANIZER ISOLATION
-- Backend uses service_role key (bypasses RLS safely after API ownership checks).
-- Direct anon/authenticated PostgREST access is locked down strictly to owner rows.
-- ============================================================

ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE events ENABLE ROW LEVEL SECURITY;
ALTER TABLE event_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE event_access_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE photographs ENABLE ROW LEVEL SECURITY;
ALTER TABLE detected_faces ENABLE ROW LEVEL SECURITY;
ALTER TABLE facial_embeddings ENABLE ROW LEVEL SECURITY;
ALTER TABLE face_searches ENABLE ROW LEVEL SECURITY;
ALTER TABLE face_search_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE processing_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE google_drive_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE google_drive_imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE model_evaluations ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE match_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE invite_codes ENABLE ROW LEVEL SECURITY;

-- Profiles: user can only see/update their own profile
DROP POLICY IF EXISTS profiles_self_select ON profiles;
CREATE POLICY profiles_self_select ON profiles FOR SELECT USING (auth.uid() = id);
DROP POLICY IF EXISTS profiles_self_update ON profiles;
CREATE POLICY profiles_self_update ON profiles FOR UPDATE USING (auth.uid() = id);

-- Events: strict organizer ownership isolation
DROP POLICY IF EXISTS events_owner_all ON events;
CREATE POLICY events_owner_all ON events
    FOR ALL USING (auth.uid() = created_by)
    WITH CHECK (auth.uid() = created_by);

-- Event access tokens: owner only
DROP POLICY IF EXISTS event_tokens_owner_all ON event_access_tokens;
CREATE POLICY event_tokens_owner_all ON event_access_tokens
    FOR ALL USING (EXISTS (SELECT 1 FROM events e WHERE e.id = event_access_tokens.event_id AND e.created_by = auth.uid()));

-- Photographs: owner only
DROP POLICY IF EXISTS photos_owner_all ON photographs;
CREATE POLICY photos_owner_all ON photographs
    FOR ALL USING (EXISTS (SELECT 1 FROM events e WHERE e.id = photographs.event_id AND e.created_by = auth.uid()));

-- Detected faces: owner only
DROP POLICY IF EXISTS detected_faces_owner_all ON detected_faces;
CREATE POLICY detected_faces_owner_all ON detected_faces
    FOR ALL USING (EXISTS (SELECT 1 FROM events e WHERE e.id = detected_faces.event_id AND e.created_by = auth.uid()));

-- Facial embeddings: STRICT owner only (never exposed to anon/public!)
DROP POLICY IF EXISTS embeddings_owner_all ON facial_embeddings;
CREATE POLICY embeddings_owner_all ON facial_embeddings
    FOR ALL USING (EXISTS (SELECT 1 FROM events e WHERE e.id = facial_embeddings.event_id AND e.created_by = auth.uid()));

-- Processing jobs: owner only
DROP POLICY IF EXISTS processing_jobs_owner_all ON processing_jobs;
CREATE POLICY processing_jobs_owner_all ON processing_jobs
    FOR ALL USING (
        created_by = auth.uid()
        OR EXISTS (SELECT 1 FROM events e WHERE e.id = processing_jobs.event_id AND e.created_by = auth.uid())
    );

-- Google Drive connections: owner profile only
DROP POLICY IF EXISTS drive_conn_owner_all ON google_drive_connections;
CREATE POLICY drive_conn_owner_all ON google_drive_connections
    FOR ALL USING (profile_id = auth.uid())
    WITH CHECK (profile_id = auth.uid());

-- Google Drive imports: owner only
DROP POLICY IF EXISTS drive_imports_owner_all ON google_drive_imports;
CREATE POLICY drive_imports_owner_all ON google_drive_imports
    FOR ALL USING (EXISTS (SELECT 1 FROM events e WHERE e.id = google_drive_imports.event_id AND e.created_by = auth.uid()));

-- Face searches & results: owner of event OR the attendee who performed it
DROP POLICY IF EXISTS face_searches_owner_select ON face_searches;
CREATE POLICY face_searches_owner_select ON face_searches
    FOR SELECT USING (
        customer_id = auth.uid()
        OR EXISTS (SELECT 1 FROM events e WHERE e.id = face_searches.event_id AND e.created_by = auth.uid())
    );

DROP POLICY IF EXISTS face_search_results_owner_select ON face_search_results;
CREATE POLICY face_search_results_owner_select ON face_search_results
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM face_searches s
            JOIN events e ON e.id = s.event_id
            WHERE s.id = face_search_results.search_id
              AND (s.customer_id = auth.uid() OR e.created_by = auth.uid())
        )
    );

-- Model evaluations: owner only
DROP POLICY IF EXISTS model_evals_owner_all ON model_evaluations;
CREATE POLICY model_evals_owner_all ON model_evaluations
    FOR ALL USING (
        created_by = auth.uid()
        OR EXISTS (SELECT 1 FROM events e WHERE e.id = model_evaluations.event_id AND e.created_by = auth.uid())
    );

-- Notifications: recipient only
DROP POLICY IF EXISTS notifications_owner_all ON notifications;
CREATE POLICY notifications_owner_all ON notifications
    FOR ALL USING (profile_id = auth.uid());

-- Audit logs: actor or event owner (platform admins query via service_role backend)
DROP POLICY IF EXISTS audit_logs_owner_select ON audit_logs;
CREATE POLICY audit_logs_owner_select ON audit_logs
    FOR SELECT USING (
        actor_id = auth.uid()
        OR EXISTS (SELECT 1 FROM events e WHERE e.id = audit_logs.event_id AND e.created_by = auth.uid())
    );

-- Match feedback: event owner only
DROP POLICY IF EXISTS match_feedback_owner_select ON match_feedback;
CREATE POLICY match_feedback_owner_select ON match_feedback
    FOR SELECT USING (EXISTS (SELECT 1 FROM events e WHERE e.id = match_feedback.event_id AND e.created_by = auth.uid()));

-- Invite codes: strictly blocked for non-service-role clients
DROP POLICY IF EXISTS invite_codes_deny_all ON invite_codes;
CREATE POLICY invite_codes_deny_all ON invite_codes FOR ALL USING (FALSE);

-- Supabase Private Storage Bucket Policy (run in SQL editor if using Supabase Storage)
-- Ensure bucket 'eventlens-photos' has public = false:
-- UPDATE storage.buckets SET public = false WHERE id = 'eventlens-photos';
