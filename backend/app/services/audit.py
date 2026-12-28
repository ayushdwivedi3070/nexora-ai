import json
import re
from sqlalchemy.orm import Session
from app.core.logging import request_id_ctx
from app.models.platform import AuditLog


def slugify(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return slug or "workspace"


def record_audit_event(
    db: Session,
    *,
    organization_id: str,
    action: str,
    resource_type: str,
    user_id: str | None = None,
    workspace_id: str | None = None,
    resource_id: str | None = None,
    details: dict | None = None,
) -> AuditLog:
    entry = AuditLog(
        organization_id=organization_id,
        workspace_id=workspace_id,
        user_id=user_id,
        action=action,
        resource_type=resource_type,
        resource_id=resource_id,
        request_id=request_id_ctx.get(),
        details_json=json.dumps(details) if details else None,
    )
    db.add(entry)
    return entry
