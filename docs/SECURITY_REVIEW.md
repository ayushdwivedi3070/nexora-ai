# NEXORA AI — Security Review

**Review Date:** 2026-12-25  
**Scope:** Phases 1–8 (`backend/` and `frontend/`)

---

## 1. Implemented Controls

| Domain | Control Implemented | Verification |
|---|---|---|
| Authentication | PBKDF2-HMAC-SHA256 (600,000 iterations, random 16-byte salt) + HS256 JWT with `jti` server-side revocation (`user_sessions`) | Verified in `test_phase1.py` |
| Backend RBAC & Tenancy | `require_permission(...)` FastAPI dependencies + explicit `organization_id` / `workspace_id` filtering on all endpoints | Verified in `test_phase1.py`, `test_phase2.py`, `test_phase7.py` |
| Credential Storage | Fernet symmetric encryption at rest (`services/secrets.py`) + config sanitization stripping `password`, `token`, `api_key`, `secret` | Verified in `test_phase2.py` |
| SSRF Protection | `validate_public_url` blocks non-HTTP schemes, `localhost`, loopback, private, link-local (`169.254.169.254`), and reserved IPs | Verified in `test_phase2.py` |
| File Upload Safety | Extension allowlist (`.csv`, `.xlsx`), 25 MB size cap, UUID-based storage paths preventing path traversal | Verified in `test_phase2.py` |
| Safe ETL Expressions | AST-based `safe_eval_expression` (no `eval()` / `exec()`) | Verified in `test_phase3.py` |
| AI Copilot SQL Security | `validate_readonly_sql` rejects DDL/DML/multi-statements/comments/non-allowlisted tables; runs in `PRAGMA query_only = ON` sandbox over tenant rows only | Verified in `test_phase6.py` |
| Audit Trail | `record_audit_event` logs auth, ingestion, schema mapping, pipeline execution, ML training/approval, Copilot queries, exports, recommendation approvals, and governance certification | Verified in `test_phase8_e2e.py` |

---

## 2. Residual Risks & Production Hardening Prerequisites

1. **Rate Limiting & Reverse Proxy:** Application-level rate limiting is not yet enabled in FastAPI; deploy behind a reverse proxy (e.g., NGINX / AWS ALB / Cloudflare) with TLS termination and rate limiting.
2. **Secret Management:** `SECRET_KEY` defaults to a development placeholder in `config.py` if unset. Production deployments **must** inject a high-entropy `SECRET_KEY` and manage secrets via a secret manager.
3. **Database Engine:** Automated tests and local dev migrations ran against SQLite; production deployments must run `alembic upgrade head` against PostgreSQL 14+ and configure automated backups.
4. **File/Model Artifact Encryption:** Uploaded files and `.pkl` model artifacts are stored on local disk under `backend/storage/`. In production, use private S3-compatible object storage with server-side encryption.
