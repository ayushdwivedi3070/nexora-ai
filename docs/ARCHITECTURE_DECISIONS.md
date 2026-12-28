# NEXORA AI — Architecture Decision Records (ADRs)

## ADR-001: Modular Monolith Over Microservices
- **Status:** Accepted (Phase 1)
- **Context:** NEXORA AI spans 13 functional modules across BI, ETL, ML, and AI.
- **Decision:** Build a single FastAPI backend organized into strict domain modules and service boundaries, paired with a React + TypeScript SPA.
- **Rationale:** Avoids premature distributed-systems overhead, simplifies transactional consistency across tenant/auth/metadata tables, and preserves clean boundaries for future extraction if needed.

## ADR-002: FastAPI + SQLAlchemy 2.0 + Alembic
- **Status:** Accepted (Phase 1)
- **Context:** Target stack specifies Python + FastAPI + Pydantic + SQLAlchemy + Alembic + PostgreSQL.
- **Decision:** Use FastAPI with Pydantic v2 schemas, SQLAlchemy 2.0 declarative models, and Alembic migrations. Support PostgreSQL in production/development via `DATABASE_URL` and SQLite in isolated automated tests.
- **Rationale:** Strong type safety, automatic OpenAPI contract generation, and clean migration history.

## ADR-003: JWT Access Tokens with Server-Side Session Revocation
- **Status:** Accepted (Phase 1)
- **Context:** The SPA needs stateless-friendly API auth that also supports explicit logout and session revocation.
- **Decision:** Issue signed JWTs containing `sub`, `jti`, `org_id`, and `exp`, backed by a `user_sessions` table tracking active/revoked `jti` tokens, with PBKDF2-HMAC-SHA256 / Argon2 password hashing.
- **Rationale:** Enables fast verification while guaranteeing immediate logout and session invalidation on the backend.

## ADR-004: Granular Backend RBAC + Frontend Route Guards
- **Status:** Accepted (Phase 1)
- **Context:** Five initial roles (`Owner`, `Administrator`, `Analyst`, `Data Engineer`, `Executive/Viewer`) require different module access.
- **Decision:** Map roles to granular permission strings (e.g., `overview:read`, `data_sources:write`, `admin:manage`) enforced via FastAPI dependencies on every protected endpoint. Frontend route guards mirror these permissions for UX only.
- **Rationale:** UI visibility is never a security boundary; backend enforcement guarantees protection against direct API calls.

## ADR-005: Enterprise Design System Informed by Reference Screenshots
- **Status:** Accepted (Phase 1)
- **Context:** Four UI reference screenshots were provided showing clean light analytical cards, structured dark-sidebar/light-content layouts, and dark-teal glassmorphic accents.
- **Decision:** Implement a cohesive dual-theme (Light default + Dark mode) design system using neutral slate surfaces, crisp card borders, restrained blue/indigo primary accents, and semantic status tokens, with `150–250ms` transitions and `prefers-reduced-motion` support.
- **Rationale:** Delivers a polished enterprise SaaS feel without copying any reference brand or sacrificing readability and accessibility.
