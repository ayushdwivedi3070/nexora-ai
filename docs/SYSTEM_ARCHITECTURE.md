# NEXORA AI — System Architecture

**Version:** 1.0 (Phase 1 Foundation)  
**Architectural Style:** Modular Monolith

---

## 1. High-Level Architecture

NEXORA AI is structured as a **modular monolith** with strict separation between the presentation layer (`frontend/`), API & orchestration layer (`backend/app/api`), domain services (`backend/app/services` & `backend/app/modules`), and persistence layer (`backend/app/db` & `backend/app/models`).

```text
┌────────────────────────────────────────────────────────────────────┐
│                     React + TypeScript + Vite UI                   │
│  App Shell | Design System | Auth Context | Workspace Switcher     │
└─────────────────────────────────┬──────────────────────────────────┘
                                  │ HTTPS / JSON (/api/v1)
┌─────────────────────────────────▼──────────────────────────────────┐
│                         FastAPI Application                        │
│  Correlation ID Middleware | CORS | Validation | Error Envelope    │
│  JWT Auth | Tenant/Workspace Context | Granular RBAC Enforcement   │
├────────────────────────────────────────────────────────────────────┤
│                      Modular Business Services                     │
│  Phase 1: Auth, Users, Organizations, Workspaces, Roles/RBAC       │
│  Planned: Sources, Ingestion, ETL, Quality, Metrics, Analytics,    │
│           ML, Copilot, Investigations, Recommendations,            │
│           Simulations, Monitoring, Reports, Governance             │
└─────────────────────────────────┬──────────────────────────────────┘
                                  │ SQLAlchemy 2.0 + Alembic
┌─────────────────────────────────▼──────────────────────────────────┐
│                 PostgreSQL (Primary) / SQLite (Test)               │
│  Tenant-scoped tables with explicit organization_id / workspace_id │
└────────────────────────────────────────────────────────────────────┘
```

---

## 2. Module Boundaries

Every domain module is isolated behind explicit service interfaces and Pydantic schemas:

| Module | Phase | Responsibility |
|---|---|---|
| `auth` | 1 | Login, logout, token issuance/revocation, password hashing |
| `organizations` | 1 | Multi-tenant organizations, workspaces, memberships |
| `rbac` | 1 | Roles (`Owner`, `Administrator`, `Analyst`, `Data Engineer`, `Executive/Viewer`) and granular permissions |
| `connections` / `ingestion` | 2 | File uploads, DB/API connectors, schema discovery, sync runs |
| `etl` / `quality` | 3 | Profiling, quality rules, schema mapping, Bronze/Silver/Gold pipelines |
| `metrics` / `analytics` | 4 | Governed semantic KPI layer, executive & domain dashboards |
| `ml` | 5 | Suitability checks, training, registry, inference, drift |
| `copilot` | 6 | Provider-neutral LLM, RAG, validated read-only SQL tools |
| `decisions` | 7 | Investigations, root-cause analysis, recommendations, scenario simulator |
| `monitoring` / `reports` / `governance` | 8 | Alerts, scheduled exports, catalog, glossary, lineage, audit |

---

## 3. Cross-Cutting Conventions

- **API Versioning:** All REST endpoints live under `/api/v1/...` (plus `/health` and `/api/v1/health`).
- **Error Response Envelope:** Standardized JSON error shape:
  ```json
  {
    "error": {
      "code": "FORBIDDEN",
      "message": "Missing required permission: data_sources:write",
      "request_id": "req_...",
      "details": null
    }
  }
  ```
- **Correlation / Request IDs:** Every request receives an `X-Request-ID` header (echoed or generated) and is attached to structured logs.
- **Tenant Isolation:** Every workspace- or organization-scoped query filters explicitly by `organization_id` / `workspace_id` verified from the authenticated user's membership on the backend.
- **Database Migrations:** Managed exclusively via Alembic (`alembic upgrade head`), using additive, reversible migrations.
