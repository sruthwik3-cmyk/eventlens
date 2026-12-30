# EventLens REST API Documentation

Interactive OpenAPI / Swagger UI is served live at `http://127.0.0.1:8000/docs`.

## Endpoint Summary

### Authentication (`/api/auth`)
- `GET  /api/auth/admin-bootstrap-status` — Checks whether first-run admin bootstrap is active.
- `POST /api/auth/register` — Register customer or invite-gated admin.
- `POST /api/auth/login` — Authenticate and receive JWT bearer token.
- `GET  /api/auth/profile` — Fetch current user profile.
- `PUT  /api/auth/profile` — Update name or biometric consent.
- `DELETE /api/auth/my-search-history` — Delete attendee's own search history.
- `GET  /api/auth/users` *(admin)* — List all registered accounts.
- `GET  /api/auth/notifications` — List user/system notifications.
- `PATCH /api/auth/notifications/{id}/read` — Mark notification read.

### Events (`/api/events`)
- `GET  /api/events/stats/dashboard` *(admin)* — Real database KPIs, recent events, uploads, searches.
- `POST /api/events` *(admin)* — Create event + auto-generate QR token and PNG.
- `GET  /api/events` — List published events (admins see all).
- `GET  /api/events/{event_id}` — Event details.
- `PUT  /api/events/{event_id}` *(admin)* — Update event metadata, status, or passcode.
- `DELETE /api/events/{event_id}` *(admin)* — Delete event and cascaded records.
- `POST /api/events/{event_id}/cover` *(admin)* — Upload cover image.

### Photographs & Processing
- `POST /api/events/{event_id}/photos/upload` *(admin)* — Multi-file or ZIP upload with SHA-256 deduplication and auto-processing.
- `GET  /api/events/{event_id}/photos` *(admin)* — List event photographs.
- `GET  /api/photos/{photo_id}/file` — Serve original or WebP thumbnail (`?thumb=true`).
- `GET  /api/photos/{photo_id}/download` — Download original photograph.
- `DELETE /api/photos/{photo_id}` *(admin)* — Delete photo and embeddings.
- `GET  /api/photos/{photo_id}/faces` *(admin)* — Inspect detected face boxes, confidence, blur, cluster, and label.
- `POST /api/photos/{photo_id}/process` *(admin)* — Process/reprocess single photo.
- `POST /api/events/{event_id}/process` *(admin)* — Queue batch face processing job.
- `GET  /api/processing/{job_id}` — Poll job progress.

### QR Code Management & Public Access
- `POST /api/events/{event_id}/qr` *(admin)* — Generate or regenerate (`?regenerate=true`) QR token.
- `GET  /api/events/{event_id}/qr` *(admin)* — Fetch QR metadata & scan count.
- `GET  /api/events/{event_id}/qr/download?format=png|pdf` — Download QR as PNG or printable A4 PDF.
- `PATCH /api/events/{event_id}/qr/status` *(admin)* — Activate or deactivate QR token.
- `GET  /api/e/{event_token}` — Public QR resolution endpoint for attendees.

### Face Search (`/api/face-search`)
- `POST /api/face-search` — Multipart selfie upload + consent + KNN & Cosine matching (selfie never saved to disk).
- `GET  /api/face-search/history/me` — Authenticated attendee search history.
- `GET  /api/face-search/{search_id}` — Search metadata and ranked results.
- `POST /api/face-search/{search_id}/download-zip` — Download all matched photos as a single ZIP.

### DMML Analytics & Evaluation (`/api/dmml`)
- `GET  /api/dmml/model-info` — Active vision backend, model name, version, embedding dimension.
- `GET  /api/dmml/analytics` *(admin)* — Real histogram, processing stats, latency, cluster summary.
- `GET  /api/dmml/clusters` *(admin)* — Run K-Means + 2D PCA + Elbow + Cosine Silhouette.
- `PATCH /api/dmml/faces/{face_id}/label` *(admin)* — Assign consent-based identity label for evaluation.
- `GET  /api/dmml/evaluation` *(admin)* — Evaluation run history.
- `POST /api/dmml/evaluation/run` *(admin)* — Compute Precision, Recall, F1, Confusion Matrix, FMR, FNMR.

### Google Drive OAuth 2.0 (`/api/google-drive`)
- `GET  /api/google-drive/status` *(admin)* — OAuth configuration & connection status.
- `GET  /api/google-drive/connect` *(admin)* — Generate Google OAuth authorization URL.
- `GET  /api/google-drive/callback` — Exchange OAuth code and store tokens.
- `GET  /api/google-drive/folders` *(admin)* — List authorized Drive folders.
- `POST /api/google-drive/import` *(admin)* — Import folder images into an event and queue face detection.
