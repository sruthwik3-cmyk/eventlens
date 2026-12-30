# EventLens — AI-Powered Event Photo Gallery with Face Recognition & DMML

> **Your Memories, Found in Seconds.**

EventLens is a full-stack web application that lets event attendees find their photographs from large event galleries by scanning a unique event QR code and uploading a selfie. It combines real deep-learning face detection & alignment (**OpenCV YuNet + SFace**, with optional **InsightFace ArcFace** support) with authentic Data Mining & Machine Learning (**KNN, Cosine Similarity, K-Means Clustering, PCA, and statistical Model Evaluation**).

## Project Structure

```text
EVENTLENS_Mini project/
├── backend/
│   ├── app/
│   │   ├── api/          # auth, events, photos, qr, search, dmml, google_drive
│   │   ├── core/         # config, JWT/bcrypt security, RBAC
│   │   ├── database/     # SQLAlchemy engine & session (SQLite local / Postgres prod)
│   │   ├── dmml/         # face_detection, feature_extraction, knn_search, cosine_similarity, kmeans_clustering, evaluation
│   │   ├── models/       # 15 relational SQLAlchemy entities
│   │   ├── schemas/      # Pydantic v2 request/response models
│   │   ├── services/     # qr_service, storage_service, processing_service, ws_manager
│   │   └── main.py       # FastAPI application + WebSockets
│   └── requirements.txt
├── frontend/
│   └── src/              # React + TypeScript + Tailwind + Framer Motion + Recharts
├── database/
│   └── schema.sql        # Production PostgreSQL + pgvector schema
├── docs/
│   ├── dmml_implementation.md
│   └── setup_guide.md
└── .env.example
```

## Quick Start (Local Development)

### 1. Start the Backend (FastAPI)

```powershell
cd backend
python -m uvicorn app.main:app --reload --port 8000
```

- Swagger API Docs: http://localhost:8000/docs
- Health Check: http://localhost:8000/api/health
- Default local DB: SQLite (`backend/eventlens.db`, created automatically on startup)
- Active CV pipeline: OpenCV YuNet (`face_detection_yunet_2023mar.onnx`) + SFace 128-D deep embeddings (`face_recognition_sface_2021dec.onnx`)

### 2. Start the Frontend (React + Vite)

```powershell
cd frontend
npm run dev
```

- Web App: http://localhost:5173
- Organizer Portal: http://localhost:5173/admin/login (first admin account requires no invite code; subsequent admins require `ADMIN_INVITE_CODE` from `.env`)
- Student Portal: http://localhost:5173/login

### 3. Production Upgrades (Optional via `.env`)

Copy `.env.example` to `.env` to enable:
- **PostgreSQL + pgvector**: Set `DATABASE_URL=postgresql://...` and apply `database/schema.sql`.
- **Google Drive OAuth 2.0**: Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI`.
- **InsightFace ArcFace (512-D)**: Install `insightface` + `onnxruntime` on Python 3.10–3.12 and set `FACE_MODEL_BACKEND=insightface`.
- **Public QR URLs**: Set `FRONTEND_BASE_URL` to your deployed domain (e.g., `https://eventlens.com`).
