# EventLens Setup & Deployment Guide

## Prerequisites
- **Python 3.10+** (verified on Python 3.14.2 with OpenCV 5.1.0 YuNet + SFace)
- **Node.js 18+** & **npm**

## Local Development

```powershell
# 1. Backend
cd backend
pip install -r requirements.txt
python -m uvicorn app.main:app --reload --port 8000

# 2. Frontend (separate terminal)
cd frontend
npm install
npm run dev
```

Visit `http://localhost:5173`. The first admin registered via `/admin/register` does not require an invite code.

## Production Deployment

1. **Database (Supabase / PostgreSQL):**
   - Create a Postgres database and run `database/schema.sql`.
   - Set `DATABASE_URL=postgresql://USER:PASS@HOST:5432/DBNAME`.
2. **Backend (Render / Railway / Fly.io):**
   - Configure env vars from `.env.example` (`SECRET_KEY`, `ADMIN_INVITE_CODE`, `FRONTEND_BASE_URL`, `CORS_ORIGINS`).
   - Run `uvicorn app.main:app --host 0.0.0.0 --port $PORT`.
3. **Frontend (Vercel):**
   - Root directory: `frontend`, build command: `npm run build`, output: `dist`.
   - Set `VITE_API_BASE_URL=https://your-backend-domain/api` and `VITE_BACKEND_ORIGIN=https://your-backend-domain`.
4. **Google Drive OAuth (Optional):**
   - Create OAuth 2.0 Web Client credentials in Google Cloud Console with Drive readonly scope.
   - Add `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI` to backend `.env`.
