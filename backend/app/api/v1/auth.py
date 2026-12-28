from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.api.deps import CurrentAuth, get_current_auth
from app.core.security import (
    Role,
    create_access_token,
    hash_password,
    permissions_for_role,
    verify_password,
)
from app.db.session import get_db
from app.models.platform import AccessRequest, Organization, OrganizationMembership, User, UserSession, Workspace
from app.schemas.platform import (
    AccessRequestSubmittedOut,
    AuthContextOut,
    EmployeeAccessRequestCreate,
    LoginRequest,
    OrganizationOut,
    PublicOrganizationOut,
    RegisterRequest,
    TokenResponse,
    UserOut,
    WorkspaceOut,
)
from app.services.audit import record_audit_event, slugify

router = APIRouter(prefix="/auth", tags=["auth"])

_ALLOWED_IMAGE_PREFIXES = (
    "data:image/png;base64,",
    "data:image/jpeg;base64,",
    "data:image/jpg;base64,",
    "data:image/webp;base64,",
)


def _build_auth_context(db: Session, user: User, org: Organization, role: str) -> AuthContextOut:
    workspaces = (
        db.query(Workspace)
        .filter(Workspace.organization_id == org.id)
        .order_by(Workspace.created_at.asc())
        .all()
    )
    return AuthContextOut(
        user=UserOut.model_validate(user),
        organization=OrganizationOut.model_validate(org),
        role=role,
        permissions=permissions_for_role(role),
        workspaces=[WorkspaceOut.model_validate(ws) for ws in workspaces],
    )


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)) -> TokenResponse:
    email_norm = payload.email.lower().strip()
    if db.query(User).filter(User.email == email_norm).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email is already registered")

    base_slug = slugify(payload.organization_name)
    slug = base_slug
    counter = 1
    while db.query(Organization).filter(Organization.slug == slug).first():
        counter += 1
        slug = f"{base_slug}-{counter}"

    org = Organization(name=payload.organization_name.strip(), slug=slug)
    db.add(org)
    db.flush()

    workspace = Workspace(
        organization_id=org.id,
        name=payload.workspace_name.strip(),
        slug=slugify(payload.workspace_name),
        industry="Retail & E-commerce",
    )
    db.add(workspace)

    user = User(
        email=email_norm,
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        is_active=True,
    )
    db.add(user)
    db.flush()

    membership = OrganizationMembership(
        organization_id=org.id,
        user_id=user.id,
        role=Role.OWNER.value,
    )
    db.add(membership)

    token, jti, expires_at = create_access_token(user_id=user.id, organization_id=org.id)
    db.add(UserSession(user_id=user.id, jti=jti, expires_at=expires_at))

    record_audit_event(
        db,
        organization_id=org.id,
        workspace_id=workspace.id,
        user_id=user.id,
        action="auth.register",
        resource_type="organization",
        resource_id=org.id,
    )
    db.commit()

    return TokenResponse(
        access_token=token,
        expires_at=expires_at,
        context=_build_auth_context(db, user, org, membership.role),
    )


@router.get("/organizations", response_model=list[PublicOrganizationOut])
def list_public_organizations(db: Session = Depends(get_db)) -> list[PublicOrganizationOut]:
    orgs = db.query(Organization).order_by(Organization.name.asc()).all()
    return [PublicOrganizationOut(name=o.name, slug=o.slug) for o in orgs]


@router.post("/request-access", response_model=AccessRequestSubmittedOut, status_code=status.HTTP_201_CREATED)
def request_employee_access(
    payload: EmployeeAccessRequestCreate,
    db: Session = Depends(get_db),
) -> AccessRequestSubmittedOut:
    email_norm = payload.email.lower().strip()
    if db.query(User).filter(User.email == email_norm).first():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An active account with this email already exists. Please sign in.",
        )

    slug_norm = payload.organization_slug.strip().lower()
    org = (
        db.query(Organization)
        .filter((Organization.slug == slug_norm) | (Organization.name.ilike(payload.organization_slug.strip())))
        .first()
    )
    if not org:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Organization not found. Check the organization name or code.",
        )

    avatar_clean: str | None = None
    if payload.avatar_data:
        raw = payload.avatar_data.strip()
        if not raw.startswith(_ALLOWED_IMAGE_PREFIXES):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Only PNG, JPEG, or WEBP profile images are allowed.",
            )
        avatar_clean = raw

    existing = (
        db.query(AccessRequest)
        .filter(AccessRequest.organization_id == org.id, AccessRequest.email == email_norm)
        .order_by(AccessRequest.created_at.desc())
        .first()
    )
    if existing and existing.status == "pending":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A request for this email is already pending admin approval.",
        )

    req = AccessRequest(
        organization_id=org.id,
        email=email_norm,
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        requested_role=payload.requested_role,
        department_note=payload.department_note.strip() if payload.department_note else None,
        avatar_data=avatar_clean,
        status="pending",
    )
    db.add(req)
    db.flush()

    record_audit_event(
        db,
        organization_id=org.id,
        action="auth.access_request_created",
        resource_type="access_request",
        resource_id=req.id,
        details={"email": email_norm, "requested_role": payload.requested_role},
    )
    db.commit()

    return AccessRequestSubmittedOut(
        id=req.id,
        organization_name=org.name,
        email=req.email,
        requested_role=req.requested_role,
        status=req.status,
        message=(
            f"Request sent to {org.name}. Your Owner/Administrator will review and approve your "
            f"{req.requested_role} access before you can sign in."
        ),
    )


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> TokenResponse:
    email_norm = payload.email.lower().strip()
    user = db.query(User).filter(User.email == email_norm).first()
    if not user:
        pending_req = (
            db.query(AccessRequest)
            .filter(AccessRequest.email == email_norm)
            .order_by(AccessRequest.created_at.desc())
            .first()
        )
        if pending_req and verify_password(payload.password, pending_req.password_hash):
            if pending_req.status == "pending":
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Your employee access request is pending approval by your Organization Owner/Administrator.",
                )
            if pending_req.status == "rejected":
                reason = f" Reason: {pending_req.review_note}" if pending_req.review_note else ""
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail=f"Your access request was declined by the Organization Owner/Administrator.{reason}",
                )
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")

    if not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")

    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is disabled")

    membership = db.query(OrganizationMembership).filter(OrganizationMembership.user_id == user.id).first()
    if not membership:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No organization membership found")

    org = db.query(Organization).filter(Organization.id == membership.organization_id).first()
    if not org:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Organization not found")

    token, jti, expires_at = create_access_token(user_id=user.id, organization_id=org.id)
    db.add(UserSession(user_id=user.id, jti=jti, expires_at=expires_at))
    record_audit_event(
        db,
        organization_id=org.id,
        user_id=user.id,
        action="auth.login",
        resource_type="user",
        resource_id=user.id,
    )
    db.commit()

    return TokenResponse(
        access_token=token,
        expires_at=expires_at,
        context=_build_auth_context(db, user, org, membership.role),
    )


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(auth: CurrentAuth = Depends(get_current_auth), db: Session = Depends(get_db)) -> None:
    session = db.query(UserSession).filter(UserSession.jti == auth.jti).first()
    if session and session.revoked_at is None:
        session.revoked_at = datetime.now(timezone.utc)
        record_audit_event(
            db,
            organization_id=auth.organization.id,
            user_id=auth.user.id,
            action="auth.logout",
            resource_type="session",
            resource_id=session.id,
        )
        db.commit()


@router.get("/me", response_model=AuthContextOut)
def me(auth: CurrentAuth = Depends(get_current_auth), db: Session = Depends(get_db)) -> AuthContextOut:
    return _build_auth_context(db, auth.user, auth.organization, auth.membership.role)
