# EventLens System Architecture

```mermaid
flowchart LR
    U["Attendee / Student"] -->|Scan QR / Selfie| FE["React + TypeScript + Vite"]
    A["Admin / Organizer"] -->|Events, Uploads, DMML| FE
    FE -->|REST + JWT| API["FastAPI Backend"]
    FE <-->|WebSocket Live Updates| WS["ConnectionManager (/ws)"]
    API --> DB["SQLAlchemy ORM (SQLite / PostgreSQL + pgvector)"]
    API --> ST["Private Storage (Uploads / Thumbnails / QR)"]
    API --> CV["OpenCV YuNet + SFace (or InsightFace ArcFace)"]
    CV --> DMML["Scikit-learn (KNN, Cosine, K-Means, PCA, Eval)"]
    API -.->|Optional OAuth 2.0| GD["Google Drive API v3"]
```

## Key Design Decisions

1. **Dual-Database Readiness:** SQLAlchemy 2.0 ORM uses SQLite out of the box for local development while matching the 15-table PostgreSQL + `pgvector` production schema in `database/schema.sql`.
2. **Real Deep Learning + Transparent DMML:** YuNet detects faces with 5 landmarks; SFace produces 128-D L2-normalized embeddings. Cosine Similarity, KNN retrieval, K-Means clustering, PCA, and Confusion Matrix evaluation run in `backend/app/dmml/`.
3. **Biometric Privacy by Design:** Customer selfies are read strictly in memory (`await selfie.read()`), matched against event-scoped embeddings, and discarded immediately. Explicit consent is enforced server-side.
4. **QR Security:** Event QR codes encode only an unguessable URL token (`/e/{token}`), never photos or facial vectors. Organizers can deactivate or regenerate tokens instantly.
