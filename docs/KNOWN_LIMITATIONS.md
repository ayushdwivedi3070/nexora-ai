# NEXORA AI — Known Limitations

1. **PostgreSQL & External Connectors:** PostgreSQL 14 & 18 are installed on the host, but all automated tests and dev migrations in this build ran against SQLite. Live remote PostgreSQL/MySQL sync and Google Sheets OAuth2 require external credentials and `pymysql` (for MySQL).
2. **External LLM Provider:** No external `LLM_API_KEY` is configured; the AI Copilot runs in deterministic Semantic Tool Mode.
3. **Synchronous Execution:** Ingestion, profiling, ETL pipelines, and ML training run synchronously inside FastAPI requests (bounded by `MAX_INGEST_ROWS = 50,000` and `MAX_PROFILE_ROWS = 20,000`). Celery + Redis workers should be added for larger enterprise datasets.
4. **Notification Channels & PDF Export:** Alerts are managed in-app (no external email/Slack provider configured); report downloads support CSV and Excel (`.xlsx`).
5. **Lineage Granularity:** Governance tracks **dataset-level** lineage (`Bronze -> Pipeline -> Silver/Gold`), not column-level lineage.
6. **Interactive Browser Verification:** Frontend was verified via `tsc -b && vite build`; interactive browser E2E tests (Playwright/Cypress) were not executed.
