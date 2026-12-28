from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.api.deps import CurrentAuth, require_permission
from app.db.session import get_db
from app.models.platform import Workspace
from app.schemas.platform import WorkspaceCreate, WorkspaceOut
from app.services.audit import record_audit_event, slugify

router = APIRouter(prefix="/workspaces", tags=["workspaces"])


@router.get("", response_model=list[WorkspaceOut])
def list_workspaces(
    auth: CurrentAuth = Depends(require_permission("workspaces:read")),
    db: Session = Depends(get_db),
) -> list[WorkspaceOut]:
    items = (
        db.query(Workspace)
        .filter(Workspace.organization_id == auth.organization.id)
        .order_by(Workspace.created_at.asc())
        .all()
    )
    return [WorkspaceOut.model_validate(item) for item in items]


@router.post("", response_model=WorkspaceOut, status_code=status.HTTP_201_CREATED)
def create_workspace(
    payload: WorkspaceCreate,
    auth: CurrentAuth = Depends(require_permission("workspaces:write")),
    db: Session = Depends(get_db),
) -> WorkspaceOut:
    slug = slugify(payload.name)
    exists = (
        db.query(Workspace)
        .filter(Workspace.organization_id == auth.organization.id, Workspace.slug == slug)
        .first()
    )
    if exists:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Workspace with this name already exists")

    ws = Workspace(
        organization_id=auth.organization.id,
        name=payload.name.strip(),
        slug=slug,
        industry=payload.industry.strip(),
    )
    db.add(ws)
    db.flush()
    record_audit_event(
        db,
        organization_id=auth.organization.id,
        workspace_id=ws.id,
        user_id=auth.user.id,
        action="workspace.create",
        resource_type="workspace",
        resource_id=ws.id,
        details={"name": ws.name, "industry": ws.industry},
    )
    db.commit()
    db.refresh(ws)
    return WorkspaceOut.model_validate(ws)
