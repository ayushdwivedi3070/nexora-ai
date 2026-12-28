# NEXORA AI — Environment Setup Guide

## Prerequisites

- **Python:** 3.11+ (verified on Python 3.14.7)
- **uv** (recommended) or `pip`
- **Node.js:** 20+ (verified on Node v24.20.0, npm 11.19.0)
- **PostgreSQL:** 14+ (local installation or managed instance)

---

## 1. Environment Variables

Copy `.env.example` to `.env` in the project root (or `backend/.env`) and fill in real values. **Never commit `.env` or real credentials.**

Key variables:
- `DATABASE_URL`: PostgreSQL connection string (e.g., `postgresql+psycopg://nexora_user:CHANGE_ME@localhost:5432/nexora_db`)
- `SECRET_KEY`: Random 32+ byte secret for JWT signing
- `CORS_ORIGINS`: Comma-separated allowed frontend origins (default `http://localhost:5173`)
- `SEED_DEMO_ADMIN`: Optional (`false` by default) for local development seeding

---

## 2. Backend Setup

```powershell
cd backend
uv venv .venv
.\.venv\Scripts\Activate.ps1
uv pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```

Run backend tests:
```powershell
cd backend
.\.venv\Scripts\pytest.exe -v
```

---

## 3. Frontend Setup

```powershell
cd frontend
npm install
npm run dev
```

Build for production:
```powershell
cd frontend
npm run build
```
