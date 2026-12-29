from datetime import datetime
from typing import Literal
from pydantic import BaseModel, EmailStr, Field
from app.core.security import Role


class RegisterRequest(BaseModel):
    organization_name: str = Field(min_length=2, max_length=160)
    workspace_name: str = Field(default="Retail Analytics", min_length=2, max_length=160)
    full_name: str = Field(min_length=2, max_length=160)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class OrganizationOut(BaseModel):
    id: str
    name: str
    slug: str

    model_config = {"from_attributes": True}


class OrganizationAppearanceOut(BaseModel):
    preferences: dict | None = None
    wallpaper_url: str | None = None
    updated_at: datetime


class OrganizationAppearanceUpdate(BaseModel):
    preferences: dict
    wallpaper_url: str | None = Field(default=None, max_length=2_500_000)


class WorkspaceOut(BaseModel):
    id: str
    organization_id: str
    name: str
    slug: str
    industry: str
    created_at: datetime

    model_config = {"from_attributes": True}


class WorkspaceCreate(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    industry: str = Field(default="Retail & E-commerce", min_length=2, max_length=80)


class UserOut(BaseModel):
    id: str
    email: EmailStr
    full_name: str
    avatar_data: str | None = None
    is_active: bool

    model_config = {"from_attributes": True}


class AuthContextOut(BaseModel):
    user: UserOut
    organization: OrganizationOut
    role: str
    permissions: list[str]
    workspaces: list[WorkspaceOut]


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_at: datetime
    context: AuthContextOut


class MemberInviteRequest(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=160)
    password: str = Field(min_length=8, max_length=128)
    role: Role


class MemberOut(BaseModel):
    user_id: str
    email: EmailStr
    full_name: str
    avatar_data: str | None = None
    role: str
    is_active: bool
    joined_at: datetime


class PublicOrganizationOut(BaseModel):
    name: str
    slug: str


class EmployeeAccessRequestCreate(BaseModel):
    organization_slug: str = Field(min_length=1, max_length=160)
    full_name: str = Field(min_length=2, max_length=160)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    requested_role: Literal["Data Engineer", "Analyst", "Executive/Viewer"]
    department_note: str | None = Field(default=None, max_length=280)
    avatar_data: str | None = Field(default=None, max_length=3_000_000)


class AccessRequestSubmittedOut(BaseModel):
    id: str
    organization_name: str
    email: EmailStr
    requested_role: str
    status: str
    message: str


class AccessRequestOut(BaseModel):
    id: str
    organization_id: str
    email: EmailStr
    full_name: str
    requested_role: str
    department_note: str | None
    avatar_data: str | None
    status: str
    reviewed_by: str | None
    reviewed_at: datetime | None
    review_note: str | None
    created_at: datetime

    model_config = {"from_attributes": True}


class AccessRequestDecision(BaseModel):
    decision: Literal["approved", "rejected"]
    approved_role: Literal["Administrator", "Analyst", "Data Engineer", "Executive/Viewer"] | None = None
    review_note: str | None = Field(default=None, max_length=280)


class AuditLogOut(BaseModel):
    id: str
    organization_id: str
    workspace_id: str | None
    user_id: str | None
    action: str
    resource_type: str
    resource_id: str | None
    request_id: str | None
    details_json: str | None
    created_at: datetime

    model_config = {"from_attributes": True}
