# NEXORA AI — Enterprise Intelligence & Decision Platform

Multi-tenant Business Intelligence, Data Analytics, Machine Learning, and AI-powered Decision Intelligence platform.

## Project Status

- **Phase 1 (Current):** Project Audit, Architecture, Foundation, Auth/RBAC & Application Shell
- See [docs/IMPLEMENTATION_ROADMAP.md](docs/IMPLEMENTATION_ROADMAP.md) and [docs/ENVIRONMENT_SETUP.md](docs/ENVIRONMENT_SETUP.md).

## Quickstart

### Backend
```powershell
cd backend
uv venv .venv
.\.venv\Scripts\Activate.ps1
uv pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```

### Frontend
```powershell
cd frontend
npm install
npm run dev
```
