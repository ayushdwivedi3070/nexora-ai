# NEXORA AI — Backup and Recovery Guide

## 1. Scope of Persistent State
- **PostgreSQL Database:** All tenant, user, metadata, Bronze/Silver/Gold row tables, metrics, ML metadata, investigations, recommendations, alerts, and audit logs.
- **Object/File Storage (`backend/storage/`):** Raw uploaded CSV/XLSX files and trained `.pkl` model artifacts.

## 2. Backup Schedule (Recommended)
- **PostgreSQL:** Daily automated `pg_dump -Fc` snapshot + WAL archiving for point-in-time recovery.
- **Storage:** Daily versioned sync of `backend/storage/` to encrypted object storage.

## 3. Restore Verification Procedure
1. Provision a clean PostgreSQL database.
2. Restore snapshot: `pg_restore --clean --if-exists -d <target_db> <backup.dump>`.
3. Run `alembic upgrade head` to verify schema head (`0008_monitoring_reports_governance`).
4. Verify `GET /api/v1/health` and run `pytest` against a non-production copy.

*Note: Backup/restore was documented in Phase 8; live PostgreSQL restore drill was not executed in the sandbox.*
