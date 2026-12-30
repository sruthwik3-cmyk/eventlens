"""
EventLens Live End-to-End Audit Script.
Checks every major feature against the running backend (8000), frontend (5173),
PostgreSQL (Supabase), Supabase Storage, QR system, and real face search.
"""
import io
import requests
from PIL import Image
from app.database.session import SessionLocal
from app.models.entities import Event, EventAccessToken, Photograph, DetectedFace, FacialEmbedding, FaceSearch
from app.core.security import build_signed_qr_download_url
from app.services.supabase_service import download_photo_bytes_from_supabase, get_signed_photo_url

BASE = "http://127.0.0.1:8000/api"
FE = "http://127.0.0.1:5173"
results: list[tuple[str, bool, str]] = []


def check(name: str, ok: bool, detail: str = ""):
    results.append((name, ok, detail))
    status = "PASS" if ok else "FAIL"
    print(f"[{status}] {name}" + (f" — {detail}" if detail else ""))


def main():
    # 1. Frontend & Backend Health
    fr = requests.get(FE, timeout=5)
    check("Frontend alive (5173)", fr.status_code == 200, f"status={fr.status_code}")

    hr = requests.get(f"{BASE}/health", timeout=8)
    hd = hr.json()
    check(
        "Backend health",
        hr.status_code == 200 and hd["status"] == "ok",
        f"db={hd['database_dialect']} status={hd['database_status']}",
    )
    check("Supabase Storage configured", hd["supabase_configured"] is True, f"bucket={hd['supabase_storage_bucket']}")
    check("Google Drive OAuth configured", hd["google_drive_configured"] is True)
    check("Face model loaded", hd["face_model"]["backend"] == "opencv_yunet_sface", hd["face_model"]["model_name"])

    # 2. Auth Security Guards
    for path in ["/events", "/events/stats/dashboard", "/dmml/analytics", "/events/audit-logs/all", "/auth/users", "/google-drive/status"]:
        r = requests.get(f"{BASE}{path}", timeout=5)
        check(f"Auth guard {path}", r.status_code == 401, f"status={r.status_code}")

    # 3. DB & QR Checks
    db = SessionLocal()
    ev = db.query(Event).filter(Event.event_code == "EVT-2026-CC8710").first()
    tok = db.query(EventAccessToken).filter(EventAccessToken.event_id == ev.id).first() if ev else None
    photos = db.query(Photograph).filter(Photograph.event_id == ev.id).all() if ev else []
    faces = db.query(DetectedFace).filter(DetectedFace.event_id == ev.id).all() if ev else []
    embs = db.query(FacialEmbedding).filter(FacialEmbedding.event_id == ev.id).all() if ev else []
    db.close()

    check("Real event loaded", ev is not None, f"{ev.name} ({ev.event_code})" if ev else "missing")
    check(
        "Event photos processed",
        len(photos) > 0 and all(p.processing_status in ("completed", "no_faces") for p in photos),
        f"{len(photos)} photos, {len(faces)} faces, {len(embs)} embeddings",
    )

    if tok:
        qr_ok = requests.get(f"{BASE}/e/{tok.token}", timeout=5)
        check("QR valid token resolution", qr_ok.status_code == 200 and qr_ok.json()["is_active"] is True, f"scans={qr_ok.json().get('scan_count')}")
        check("QR no-cache header", "no-store" in qr_ok.headers.get("cache-control", ""), qr_ok.headers.get("cache-control", "missing"))

    qr_bad = requests.get(f"{BASE}/e/invalid-token-does-not-exist", timeout=5)
    check("QR invalid token rejected (404)", qr_bad.status_code == 404, f"status={qr_bad.status_code}")

    qr_unauth = requests.get(f"{BASE}/events/{ev.id}/qr/download?format=png", timeout=8)
    check("Unsigned QR download blocked (403)", qr_unauth.status_code == 403, f"status={qr_unauth.status_code}")

    qr_png_path = build_signed_qr_download_url(ev.id, fmt="png").removeprefix("/api")
    qr_png = requests.get(f"{BASE}{qr_png_path}", timeout=8)
    check("Signed QR PNG download", qr_png.status_code == 200 and len(qr_png.content) > 500, f"{len(qr_png.content)} bytes")

    qr_pdf_path = build_signed_qr_download_url(ev.id, fmt="pdf").removeprefix("/api")
    qr_pdf = requests.get(f"{BASE}{qr_pdf_path}", timeout=8)
    check("Signed QR PDF download", qr_pdf.status_code == 200 and qr_pdf.content.startswith(b"%PDF"), f"{len(qr_pdf.content)} bytes")

    # 4. Supabase signed URLs & unsigned access guard
    p_single = next((p for p in photos if p.face_count == 1), photos[0])
    t_url = get_signed_photo_url(p_single.thumbnail_path, expires_in=300)
    check("Supabase thumbnail signed URL", bool(t_url) and requests.head(t_url, timeout=8).status_code == 200, "accessible" if t_url else "empty")

    o_url = get_signed_photo_url(p_single.storage_path, expires_in=300)
    check("Supabase original signed URL", bool(o_url) and requests.head(o_url, timeout=8).status_code == 200, "accessible" if o_url else "empty")

    unauth_file = requests.get(f"{BASE}/photos/{p_single.id}/file", allow_redirects=False, timeout=5)
    check("Unsigned photo file blocked (403)", unauth_file.status_code == 403, f"status={unauth_file.status_code}")

    # 5. Live Face Search using REAL photo from Supabase Storage
    real_bytes = download_photo_bytes_from_supabase(p_single.storage_path)
    check("Supabase photo download", bool(real_bytes), f"{len(real_bytes) if real_bytes else 0} bytes")

    r_nc = requests.post(
        f"{BASE}/face-search",
        data={"event_id": ev.id, "consent_given": "false"},
        files={"selfie": ("s.jpg", real_bytes, "image/jpeg")},
        timeout=15,
    )
    check("Selfie search without consent blocked (400)", r_nc.status_code == 400, f"status={r_nc.status_code}")

    blank = Image.new("RGB", (300, 300), (120, 120, 120))
    bb = io.BytesIO()
    blank.save(bb, format="JPEG")
    r_nf = requests.post(
        f"{BASE}/face-search",
        data={"event_id": ev.id, "consent_given": "true"},
        files={"selfie": ("blank.jpg", bb.getvalue(), "image/jpeg")},
        timeout=15,
    )
    check("No-face selfie rejected (422)", r_nf.status_code == 422, f"status={r_nf.status_code}")

    r_ok = requests.post(
        f"{BASE}/face-search",
        data={"event_id": ev.id, "consent_given": "true", "threshold": "0.38", "knn_k": "20"},
        files={"selfie": ("selfie.jpg", real_bytes, "image/jpeg")},
        timeout=25,
    )
    sd = r_ok.json() if r_ok.status_code == 200 else {}
    check(
        "Real face selfie search (200)",
        r_ok.status_code == 200 and sd.get("matched_count", 0) >= 1,
        f"matched={sd.get('matched_count')} latency={sd.get('latency_ms')}ms selfie_deleted={sd.get('selfie_deleted')}",
    )

    if r_ok.status_code == 200 and sd.get("results"):
        top = sd["results"][0]
        check("Top match is exact source photo", top["photograph_id"] == p_single.id, f"cos={top['cosine_similarity']}")

        # Check ZIP download (must be non-empty — >10KB for real photos!)
        rz = requests.post(f"{BASE}/face-search/{sd['id']}/download-zip", timeout=45)
        check("ZIP download endpoint (non-empty)", rz.status_code == 200 and rz.content.startswith(b"PK") and len(rz.content) > 10000, f"{len(rz.content)} bytes")

        # Clean up test search record so analytics stay clean
        db2 = SessionLocal()
        db2.query(FaceSearch).filter(FaceSearch.id == sd["id"]).delete()
        db2.commit()
        db2.close()

    passed = sum(1 for _, ok, _ in results if ok)
    failed = sum(1 for _, ok, _ in results if not ok)
    print(f"\n=== LIVE AUDIT SUMMARY: {passed} PASSED / {failed} FAILED / {len(results)} TOTAL ===")


if __name__ == "__main__":
    main()
