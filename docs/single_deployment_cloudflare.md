# EventLens — Single Docker Container + Cloudflare Tunnel Guide (₹0 Free Setup)

This guide explains how to run **EventLens** (React frontend + FastAPI backend + OpenCV YuNet/SFace + DMML) in **one Docker container on port `8000`** and expose it publicly over **HTTPS** using **Cloudflare Tunnel** for college demonstrations.

> Your Render account and existing Render projects are completely untouched.

---

## 1. Prerequisites (Free)

1. **Docker Desktop for Windows:** https://www.docker.com/products/docker-desktop/
2. **Cloudflare Tunnel (`cloudflared`):**
   ```powershell
   winget install --id Cloudflare.cloudflared
   ```
   *(Or download `cloudflared-windows-amd64.exe` from Cloudflare's GitHub releases.)*

---

## 2. Build the Single Docker Image

From the project root (`C:\Users\ADMIN\EVENTLENS_Mini project`):

```powershell
docker build -t eventlens:latest .
```

This multi-stage build:
- Compiles `frontend/` (`npm run build`) with same-origin `/api` and `/ws` routing.
- Installs Python 3.12 + FastAPI + OpenCV + Scikit-learn.
- Embeds both ONNX models (`face_detection_yunet_2023mar.onnx` and `face_recognition_sface_2021dec.onnx`) into `/app/app/dmml/models/`.
- Serves the React SPA from `/app/static` on port `8000`.

---

## 3. Start Cloudflare Tunnel (Get Your Public HTTPS URL)

Open a terminal and run:

```powershell
cloudflared tunnel --url http://localhost:8000
```

Cloudflare prints a free temporary HTTPS URL like:

```text
https://random-words-here.trycloudflare.com
```

Keep this terminal window open during your demonstration. Press `Ctrl + C` to stop the tunnel when finished.

---

## 4. Configure `backend/.env` for the Public URL

Update these 4 lines in `backend/.env` with your `https://*.trycloudflare.com` URL so QR codes, CORS, and Google OAuth work from any phone:

```env
FRONTEND_BASE_URL=https://random-words-here.trycloudflare.com
BACKEND_BASE_URL=https://random-words-here.trycloudflare.com
CORS_ORIGINS=https://random-words-here.trycloudflare.com,http://localhost:8000
GOOGLE_REDIRECT_URI=https://random-words-here.trycloudflare.com/api/google-drive/callback
```

*(Optional)* If using Google Sign-In or Google Drive live on that tunnel URL, also add these two Authorized Redirect URIs in Google Cloud Console:
- `https://random-words-here.trycloudflare.com/api/auth/google/callback`
- `https://random-words-here.trycloudflare.com/api/google-drive/callback`

---

## 5. Run the Docker Container

```powershell
docker run --rm -p 8000:8000 --env-file backend/.env --name eventlens-app eventlens:latest
```

- **Local URL:** `http://localhost:8000`
- **Public Demo URL:** `https://random-words-here.trycloudflare.com`
- **Health Check:** `http://localhost:8000/api/health`
- **Stop Container:** `docker stop eventlens-app` (or `Ctrl + C`)

---

## 6. Limitations of Free Local + Cloudflare Tunnel Demo

1. **Temporary URL:** `cloudflared tunnel --url` generates a new random `.trycloudflare.com` subdomain each time you restart it (so regenerate/re-preview the QR code if the tunnel restarts).
2. **Laptop must stay awake:** Because the container runs on your 8 GB RAM laptop, keep your laptop plugged in and awake during the demo.
3. **Serialized Face Processing:** To stay safe within 8 GB RAM, background face-processing jobs run one batch at a time (`asyncio.Semaphore(1)`) with periodic garbage collection.
