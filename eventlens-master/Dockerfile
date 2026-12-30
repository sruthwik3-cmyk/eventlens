# ============================================================
# EventLens — Single-Container Production Build
# Stage 1: Build React + TypeScript + Vite frontend
# Stage 2: Python 3.12 + FastAPI + OpenCV YuNet/SFace + SPA
# ============================================================

# ---------- Stage 1: Frontend Build ----------
FROM node:20-alpine AS frontend-builder
WORKDIR /frontend

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY frontend/ ./
# Empty VITE_BACKEND_ORIGIN ensures same-origin /api and /ws calls
ENV VITE_API_BASE_URL=/api
ENV VITE_BACKEND_ORIGIN=
RUN npm run build


# ---------- Stage 2: Backend + Static SPA ----------
FROM python:3.12-slim AS runtime
WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    OPENCV_LOG_LEVEL=ERROR \
    OMP_NUM_THREADS=1 \
    OPENBLAS_NUM_THREADS=1 \
    MKL_NUM_THREADS=1 \
    FRONTEND_DIST_DIR=/app/static

# Minimal runtime libs for OpenCV headless + healthcheck
RUN apt-get update && apt-get install -y --no-install-recommends \
    libglib2.0-0 \
    libgl1 \
    libgomp1 \
    curl \
    && rm -rf /var/lib/apt/lists/*

COPY backend/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

COPY backend/ ./
COPY --from=frontend-builder /frontend/dist ./static

# Verify YuNet + SFace ONNX models are present in runtime image
RUN test -f /app/app/dmml/models/face_detection_yunet_2023mar.onnx && \
    test -f /app/app/dmml/models/face_recognition_sface_2021dec.onnx

RUN mkdir -p /app/storage/uploads /app/storage/thumbnails /app/storage/temp /app/storage/qr /app/storage/covers

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=8s --start-period=25s --retries=3 \
  CMD sh -c 'curl -fsS "http://127.0.0.1:${PORT:-8000}/api/health" || exit 1'

# Single worker keeps memory well under 512 MB free limit and preserves WebSocket state;
# proxy-headers ensures real client IP is preserved behind Render/reverse proxies for rate limiting
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --workers 1 --proxy-headers --forwarded-allow-ips=*"]
