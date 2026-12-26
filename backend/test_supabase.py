"""
EventLens — Supabase + PostgreSQL Connection Test
Run: python test_supabase.py

Tests Supabase Auth, Storage, and PostgreSQL connection.
Run this AFTER adding credentials to .env.
"""
import os, sys
os.environ["OPENCV_LOG_LEVEL"] = "ERROR"

from app.core.config import get_settings
from app.database.session import test_connection

settings = get_settings()
RESULTS = []

def log(name, ok, detail=""):
    RESULTS.append((name, ok, detail))
    print(f"  [{'PASS' if ok else 'FAIL'}] {name}" + (f" — {detail}" if detail else ""))

print("\n=== SUPABASE + POSTGRESQL CONFIGURATION TEST ===\n")

# ── 1. Config check ──────────────────────────────────────────────────────────
print("SECTION 1: Configuration")
log("SUPABASE_URL set",              bool(settings.SUPABASE_URL),              settings.SUPABASE_URL[:40] if settings.SUPABASE_URL else "NOT SET")
log("SUPABASE_ANON_KEY set",         bool(settings.SUPABASE_ANON_KEY),         "SET" if settings.SUPABASE_ANON_KEY else "NOT SET")
log("SUPABASE_SERVICE_ROLE_KEY set", bool(settings.SUPABASE_SERVICE_ROLE_KEY), "SET" if settings.SUPABASE_SERVICE_ROLE_KEY else "NOT SET")
log("supabase_configured property",  settings.supabase_configured)
log("DATABASE_URL type",             True, settings.DATABASE_URL[:60])
log("use_postgres property",         settings.use_postgres, str(settings.use_postgres))

# ── 2. Database connection ────────────────────────────────────────────────────
print("\nSECTION 2: Database Connection")
db_status = test_connection()
log("Database connects",    db_status["status"] == "ok", db_status.get("detail", ""))
log("Dialect",              True, db_status.get("dialect", "?"))
log("Hosted",               True, db_status.get("hosted", "?"))
if settings.use_postgres:
    log("PostgreSQL version",  True, db_status.get("version", "?"))

# ── 3. Tables check ──────────────────────────────────────────────────────────
print("\nSECTION 3: Database Tables")
try:
    from app.database.session import engine, init_db
    from sqlalchemy import inspect as sqlinsp
    init_db()
    insp = sqlinsp(engine)
    tables = insp.get_table_names()
    log("All 17 tables present", len(tables) == 17, f"{len(tables)} tables found: {', '.join(sorted(tables)[:5])}...")
    required = {
        "profiles","events","event_access_tokens","photographs","detected_faces",
        "facial_embeddings","face_searches","face_search_results","processing_jobs",
        "audit_logs","notifications","organizations","event_members",
        "google_drive_connections","google_drive_imports","model_evaluations","match_feedback"
    }
    missing = required - set(tables)
    log("No required tables missing", len(missing) == 0, f"Missing: {missing}" if missing else "All present")
except Exception as exc:
    log("Tables check", False, str(exc))

# ── 4. Supabase client ────────────────────────────────────────────────────────
print("\nSECTION 4: Supabase Client")
if not settings.supabase_configured:
    print("  [SKIP] Supabase not configured — add SUPABASE_URL, SUPABASE_ANON_KEY,")
    print("         and SUPABASE_SERVICE_ROLE_KEY to .env to enable Supabase Auth + Storage.")
else:
    try:
        from app.services.supabase_service import get_supabase, ensure_storage_bucket
        sb = get_supabase()
        log("Supabase client created", sb is not None)
        if sb:
            # Test storage bucket
            bucket_ok = ensure_storage_bucket()
            log("Storage bucket ensured", bucket_ok, settings.SUPABASE_STORAGE_BUCKET)
            # List buckets
            buckets = [b.name for b in sb.storage.list_buckets()]
            log("Bucket in list", settings.SUPABASE_STORAGE_BUCKET in buckets, str(buckets))
    except Exception as exc:
        log("Supabase client", False, str(exc))

# ── 5. psycopg2 available ─────────────────────────────────────────────────────
print("\nSECTION 5: Package Availability")
try:
    import psycopg2
    log("psycopg2 installed", True, psycopg2.__version__)
except ImportError:
    log("psycopg2 installed", False, "Run: python -m pip install psycopg2-binary")

try:
    import supabase as sb_pkg
    log("supabase SDK installed", True, sb_pkg.__version__)
except ImportError:
    log("supabase SDK installed", False, "Run: python -m pip install supabase")

# ── 6. Face model ─────────────────────────────────────────────────────────────
print("\nSECTION 6: Face Recognition Pipeline")
try:
    from app.dmml.feature_extraction import get_face_pipeline
    p = get_face_pipeline()
    log("Face pipeline initialized", p.backend != "unavailable", f"{p.backend} / {p.model_name} / {p.embedding_dim}-D")
except Exception as exc:
    log("Face pipeline", False, str(exc))

# ── Summary ───────────────────────────────────────────────────────────────────
print("\n" + "=" * 55)
print("SUMMARY")
print("=" * 55)
passed = sum(1 for _, ok, _ in RESULTS if ok)
failed = sum(1 for _, ok, _ in RESULTS if not ok)
print(f"  Passed: {passed}  Failed: {failed}  Total: {len(RESULTS)}")

print("\n=== CURRENT CONFIGURATION ===")
print("  Database:    " + ("PostgreSQL (Supabase)" if settings.use_postgres else "SQLite (local)"))
print("  Storage:     " + ("Supabase Storage (private bucket)" if settings.supabase_configured else "Local filesystem (./storage)"))
print("  Auth:        " + ("Supabase Auth + local JWT" if settings.supabase_configured else "Local JWT (bcrypt)"))
print("  Face Model:  OpenCV YuNet + SFace 128-D")
print("  DMML:        KNN + Cosine Similarity + K-Means + Evaluation")
print("  Google Drive: " + ("Configured" if settings.google_drive_configured else "Not configured"))

if not settings.supabase_configured:
    print("\n=== TO ENABLE SUPABASE + POSTGRESQL ===")
    print("  1. Create a free project at https://supabase.com")
    print("  2. Go to Project Settings -> API -> copy these 3 values:")
    print("     SUPABASE_URL=https://xxxx.supabase.co")
    print("     SUPABASE_ANON_KEY=eyJ...")
    print("     SUPABASE_SERVICE_ROLE_KEY=eyJ...  (keep secret!)")
    print("  3. Go to Project Settings -> Database -> Connection string (URI mode):")
    print("     DATABASE_URL=postgresql://postgres.[ref]:[password]@aws-0-xx.pooler.supabase.com:6543/postgres")
    print("  4. Paste all 4 values into backend/.env")
    print("  5. Restart backend: uvicorn app.main:app --reload")
    print("  6. Run this test again: python test_supabase.py")
