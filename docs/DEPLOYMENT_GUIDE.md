# NEXORA AI — Deployment Guide

## 1. Environment Configuration
1. Copy `.env.example` to `.env` and set production values:
   - `APP_ENV=production`
   - `SECRET_KEY=<64-char random hex>`
   - `DATABASE_URL=postgresql+psycopg://<user>:<password>@<host>:5432/<db>`
   - `CORS_ORIGINS=https://app.yourdomain.com`
   - Optional AI provider: `LLM_PROVIDER`, `LLM_API_KEY`
2. Ensure `backend/storage/uploads` and `backend/storage/models` are mounted on persistent, non-public storage.

## 2. Database Migration
```powershell
cd backend
.\.venv\Scripts\alembic.exe upgrade head
```

## 3. Backend Service
```powershell
cd backend
.\.venv\Scripts\uvicorn.exe app.main:app --host 0.0.0.0 --port 8000 --workers 4
```
Health check: `GET /api/v1/health` returns `{"status": "ok", "database": "connected"}`.

## 4. Frontend Build & Serving
```powershell
cd frontend
npm ci
npm run build
```
Serve `frontend/dist/` behind NGINX, Caddy, or a CDN with HTTPS and SPA fallback to `index.html`.
