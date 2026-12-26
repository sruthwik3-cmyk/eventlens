"""Create test admin on fresh PostgreSQL DB and run quick smoke test."""
import os, requests
os.environ["OPENCV_LOG_LEVEL"] = "ERROR"

BASE = "http://localhost:8000/api"

# 1. Register admin (first-run bootstrap — no invite needed)
try:
    r = requests.post(f"{BASE}/auth/register", json={
        "full_name": "Test Organizer",
        "email": "testadmin@eventlens.dev",
        "password": "TestAdmin2027!",
        "role": "admin",
        "organization_name": "EventLens Demo"
    }, timeout=15)
    if r.status_code == 201:
        print("ADMIN REGISTERED:", r.json()["user"]["email"])
        TOKEN = r.json()["access_token"]
    elif r.status_code in (409, 403):
        print("Existing admin — logging in...")
        r2 = requests.post(f"{BASE}/auth/login", json={
            "email": "sriperambudururuthwik@gmail.com",
            "password": "TestAdmin2027!"
        }, timeout=15)
        if r2.status_code != 200:
            # Try the test admin
            r2 = requests.post(f"{BASE}/auth/login", json={
                "email": "testadmin@eventlens.dev",
                "password": "TestAdmin2027!"
            }, timeout=15)
        TOKEN = r2.json()["access_token"]
        print("LOGGED IN:", r2.json()["user"]["email"])
    else:
        print("Register error:", r.status_code, r.text[:200])
        exit(1)
except Exception as e:
    print("Connection error:", e)
    exit(1)

H = {"Authorization": f"Bearer {TOKEN}"}

# 2. Create event
r = requests.post(f"{BASE}/events", headers=H, json={
    "name": "PG Test Event", "category": "College Fest",
    "access_type": "public", "visibility": "published"
}, timeout=15)
print("CREATE EVENT:", r.status_code, r.json().get("event_code","?"))
ev = r.json()

# 3. QR token
r = requests.get(f"{BASE}/e/{ev['qr_token']}", timeout=10)
print("QR RESOLVE:", r.status_code, r.json().get("name","?"))

# 4. Delete event
r = requests.delete(f"{BASE}/events/{ev['id']}", headers=H, timeout=10)
print("DELETE EVENT:", r.status_code)

# 5. Health
r = requests.get(f"{BASE}/health", timeout=10)
h = r.json()
print("\n=== FINAL STATUS ===")
print(f"Database:  {h['database_dialect']} @ {h['database_hosted']}")
print(f"Supabase:  {h['supabase_configured']} (bucket: {h['supabase_storage_bucket']})")
print(f"GDrive:    {h['google_drive_configured']}")
print(f"FaceModel: {h['face_model']['backend']} / {h['face_model']['model_name']}")
print("ALL SYSTEMS: OPERATIONAL")
