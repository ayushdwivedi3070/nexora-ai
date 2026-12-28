import hashlib
import hmac
import os
import uuid
from datetime import datetime, timedelta, timezone
from enum import Enum
import jwt
from app.core.config import get_settings


class Role(str, Enum):
    OWNER = "Owner"
    ADMINISTRATOR = "Administrator"
    ANALYST = "Analyst"
    DATA_ENGINEER = "Data Engineer"
    EXECUTIVE_VIEWER = "Executive/Viewer"


ALL_PERMISSIONS: list[str] = [
    "overview:read",
    "data_sources:read",
    "data_sources:write",
    "data_engineering:read",
    "data_engineering:write",
    "analytics:read",
    "ml:read",
    "ml:train",
    "copilot:use",
    "investigations:read",
    "investigations:write",
    "recommendations:read",
    "recommendations:write",
    "recommendations:approve",
    "simulations:read",
    "simulations:write",
    "monitoring:read",
    "reports:read",
    "reports:export",
    "governance:read",
    "governance:write",
    "workspaces:read",
    "workspaces:write",
    "admin:manage",
]

ROLE_PERMISSIONS: dict[Role, set[str]] = {
    Role.OWNER: set(ALL_PERMISSIONS),
    Role.ADMINISTRATOR: set(ALL_PERMISSIONS),
    Role.ANALYST: {
        "overview:read",
        "analytics:read",
        "ml:read",
        "ml:train",
        "copilot:use",
        "investigations:read",
        "investigations:write",
        "recommendations:read",
        "recommendations:write",
        "simulations:read",
        "simulations:write",
        "reports:read",
        "reports:export",
        "governance:read",
        "workspaces:read",
    },
    Role.DATA_ENGINEER: {
        "overview:read",
        "data_sources:read",
        "data_sources:write",
        "data_engineering:read",
        "data_engineering:write",
        "monitoring:read",
        "governance:read",
        "governance:write",
        "workspaces:read",
    },
    Role.EXECUTIVE_VIEWER: {
        "overview:read",
        "analytics:read",
        "recommendations:read",
        "recommendations:approve",
        "monitoring:read",
        "reports:read",
        "governance:read",
        "workspaces:read",
    },
}

PBKDF2_ITERATIONS = 600_000


def hash_password(password: str) -> str:
    salt = os.urandom(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, PBKDF2_ITERATIONS)
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${salt.hex()}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        algo, iter_str, salt_hex, hash_hex = stored_hash.split("$", 3)
        if algo != "pbkdf2_sha256":
            return False
        iterations = int(iter_str)
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(hash_hex)
    except ValueError:
        return False
    computed = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
    return hmac.compare_digest(computed, expected)


def create_access_token(user_id: str, organization_id: str) -> tuple[str, str, datetime]:
    settings = get_settings()
    jti = str(uuid.uuid4())
    now = datetime.now(timezone.utc)
    expires_at = now + timedelta(minutes=settings.access_token_expire_minutes)
    payload = {
        "sub": user_id,
        "org_id": organization_id,
        "jti": jti,
        "iat": int(now.timestamp()),
        "exp": int(expires_at.timestamp()),
    }
    token = jwt.encode(payload, settings.secret_key, algorithm="HS256")
    return token, jti, expires_at


def decode_access_token(token: str) -> dict:
    settings = get_settings()
    return jwt.decode(token, settings.secret_key, algorithms=["HS256"])


def permissions_for_role(role: str) -> list[str]:
    try:
        role_enum = Role(role)
        return sorted(ROLE_PERMISSIONS[role_enum])
    except ValueError:
        return []
