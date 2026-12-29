import json
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from app.api.deps import CurrentAuth, get_current_auth, require_permission
from app.core.security import hash_password
from app.db.session import get_db
from app.models.platform import AccessRequest, AuditLog, Organization, OrganizationMembership, User, UserSession
from app.schemas.platform import (
    AccessRequestDecision,
    AccessRequestOut,
    AuditLogOut,
    MemberInviteRequest,
    MemberOut,
    OrganizationAppearanceOut,
    OrganizationAppearanceUpdate,
)
from app.services.audit import record_audit_event

router = APIRouter(prefix="/admin", tags=["administration"])

_ALLOWED_WALLPAPER_PREFIXES = (
    "data:image/png;base64,",
    "data:image/jpeg;base64,",
    "data:image/jpg;base64,",
    "data:image/webp;base64,",
)


@router.get("/appearance", response_model=OrganizationAppearanceOut)
def get_org_appearance(
    auth: CurrentAuth = Depends(get_current_auth),
    db: Session = Depends(get_db),
) -> OrganizationAppearanceOut:
    org = db.query(Organization).filter(Organization.id == auth.organization.id).first()
    if not org:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Organization not found")
    prefs = None
    if org.ui_preferences_json:
        try:
            parsed = json.loads(org.ui_preferences_json)
            if isinstance(parsed, dict):
                prefs = parsed
        except ValueError:
            prefs = None
    return OrganizationAppearanceOut(
        preferences=prefs,
        wallpaper_url=org.wallpaper_data,
        updated_at=org.updated_at,
    )


@router.put("/appearance", response_model=OrganizationAppearanceOut)
def update_org_appearance(
    payload: OrganizationAppearanceUpdate,
    auth: CurrentAuth = Depends(require_permission("admin:manage")),
    db: Session = Depends(get_db),
) -> OrganizationAppearanceOut:
    org = db.query(Organization).filter(Organization.id == auth.organization.id).first()
    if not org:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Organization not found")

    wallpaper_clean: str | None = None
    if payload.wallpaper_url:
        raw = payload.wallpaper_url.strip()
        if raw and not raw.startswith(_ALLOWED_WALLPAPER_PREFIXES):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Only PNG, JPEG, or WEBP wallpaper images are allowed.",
            )
        wallpaper_clean = raw or None

    org.ui_preferences_json = json.dumps(payload.preferences)
    org.wallpaper_data = wallpaper_clean
    org.updated_at = datetime.now(timezone.utc)

    record_audit_event(
        db,
        organization_id=auth.organization.id,
        user_id=auth.user.id,
        action="admin.appearance_updated",
        resource_type="organization",
        resource_id=org.id,
        details={"theme": payload.preferences.get("theme"), "accent": payload.preferences.get("accent")},
    )
    db.commit()
    db.refresh(org)
    return OrganizationAppearanceOut(
        preferences=payload.preferences,
        wallpaper_url=org.wallpaper_data,
        updated_at=org.updated_at,
    )


@router.get("/users", response_model=list[MemberOut])
def list_org_users(
    auth: CurrentAuth = Depends(require_permission("admin:manage")),
    db: Session = Depends(get_db),
) -> list[MemberOut]:
    rows = (
        db.query(OrganizationMembership, User)
        .join(User, User.id == OrganizationMembership.user_id)
        .filter(OrganizationMembership.organization_id == auth.organization.id)
        .order_by(OrganizationMembership.created_at.asc())
        .all()
    )
    return [
        MemberOut(
            user_id=user.id,
            email=user.email,
            full_name=user.full_name,
            avatar_data=user.avatar_data,
            role=membership.role,
            is_active=user.is_active,
            joined_at=membership.created_at,
        )
        for membership, user in rows
    ]


@router.post("/users", response_model=MemberOut, status_code=status.HTTP_201_CREATED)
def invite_user(
    payload: MemberInviteRequest,
    auth: CurrentAuth = Depends(require_permission("admin:manage")),
    db: Session = Depends(get_db),
) -> MemberOut:
    email_norm = payload.email.lower().strip()
    if db.query(User).filter(User.email == email_norm).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="User with this email already exists")

    user = User(
        email=email_norm,
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        is_active=True,
    )
    db.add(user)
    db.flush()

    membership = OrganizationMembership(
        organization_id=auth.organization.id,
        user_id=user.id,
        role=payload.role.value,
    )
    db.add(membership)
    record_audit_event(
        db,
        organization_id=auth.organization.id,
        user_id=auth.user.id,
        action="admin.user_create",
        resource_type="user",
        resource_id=user.id,
        details={"role": membership.role},
    )
    db.commit()
    db.refresh(membership)

    return MemberOut(
        user_id=user.id,
        email=user.email,
        full_name=user.full_name,
        avatar_data=user.avatar_data,
        role=membership.role,
        is_active=user.is_active,
        joined_at=membership.created_at,
    )


@router.delete("/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_org_member(
    user_id: str,
    auth: CurrentAuth = Depends(require_permission("admin:manage")),
    db: Session = Depends(get_db),
) -> None:
    if user_id == auth.user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot remove your own account.",
        )

    membership = (
        db.query(OrganizationMembership)
        .filter(
            OrganizationMembership.organization_id == auth.organization.id,
            OrganizationMembership.user_id == user_id,
        )
        .first()
    )
    if not membership:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Member not found")
    if membership.role == "Owner":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Organization Owner cannot be removed.",
        )

    user = db.query(User).filter(User.id == user_id).first()
    target_email = user.email if user else None

    # Revoke active sessions immediately so removed user loses access at once
    db.query(UserSession).filter(UserSession.user_id == user_id).delete(synchronize_session=False)
    db.delete(membership)

    if target_email:
        db.query(AccessRequest).filter(
            AccessRequest.organization_id == auth.organization.id,
            AccessRequest.email == target_email,
        ).delete(synchronize_session=False)

    db.flush()
    remaining_memberships = (
        db.query(OrganizationMembership).filter(OrganizationMembership.user_id == user_id).count()
    )
    if user and remaining_memberships == 0:
        db.delete(user)

    record_audit_event(
        db,
        organization_id=auth.organization.id,
        user_id=auth.user.id,
        action="admin.member_removed",
        resource_type="user",
        resource_id=user_id,
        details={"email": target_email, "removed_role": membership.role},
    )
    db.commit()


@router.get("/audit-logs", response_model=list[AuditLogOut])
def list_audit_logs(
    limit: int = Query(default=50, ge=1, le=200),
    auth: CurrentAuth = Depends(require_permission("admin:manage")),
    db: Session = Depends(get_db),
) -> list[AuditLogOut]:
    logs = (
        db.query(AuditLog)
        .filter(AuditLog.organization_id == auth.organization.id)
        .order_by(AuditLog.created_at.desc())
        .limit(limit)
        .all()
    )
    return [AuditLogOut.model_validate(item) for item in logs]


@router.get("/access-requests", response_model=list[AccessRequestOut])
def list_access_requests(
    auth: CurrentAuth = Depends(require_permission("admin:manage")),
    db: Session = Depends(get_db),
) -> list[AccessRequestOut]:
    rows = (
        db.query(AccessRequest)
        .filter(AccessRequest.organization_id == auth.organization.id)
        .order_by(AccessRequest.created_at.desc())
        .all()
    )
    # Keep pending requests at the very top for immediate owner/admin visibility
    rows.sort(key=lambda r: 0 if r.status == "pending" else 1)
    return [AccessRequestOut.model_validate(r) for r in rows]


@router.post("/access-requests/{request_id}/decide", response_model=AccessRequestOut)
def decide_access_request(
    request_id: str,
    payload: AccessRequestDecision,
    auth: CurrentAuth = Depends(require_permission("admin:manage")),
    db: Session = Depends(get_db),
) -> AccessRequestOut:
    req = (
        db.query(AccessRequest)
        .filter(AccessRequest.id == request_id, AccessRequest.organization_id == auth.organization.id)
        .first()
    )
    if not req:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Access request not found")
    if req.status != "pending":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"Request is already {req.status}")

    req.reviewed_by = auth.user.id
    req.reviewed_at = datetime.now(timezone.utc)
    req.review_note = payload.review_note.strip() if payload.review_note else None

    if payload.decision == "approved":
        if db.query(User).filter(User.email == req.email).first():
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A user account with this email already exists.",
            )
        assigned_role = payload.approved_role or req.requested_role
        user = User(
            email=req.email,
            full_name=req.full_name,
            password_hash=req.password_hash,
            avatar_data=req.avatar_data,
            is_active=True,
        )
        db.add(user)
        db.flush()

        db.add(
            OrganizationMembership(
                organization_id=auth.organization.id,
                user_id=user.id,
                role=assigned_role,
            )
        )
        req.status = "approved"
        record_audit_event(
            db,
            organization_id=auth.organization.id,
            user_id=auth.user.id,
            action="admin.access_request_approved",
            resource_type="access_request",
            resource_id=req.id,
            details={"email": req.email, "assigned_role": assigned_role},
        )
    else:
        req.status = "rejected"
        record_audit_event(
            db,
            organization_id=auth.organization.id,
            user_id=auth.user.id,
            action="admin.access_request_rejected",
            resource_type="access_request",
            resource_id=req.id,
            details={"email": req.email, "reason": req.review_note},
        )

    db.commit()
    db.refresh(req)
    return AccessRequestOut.model_validate(req)
