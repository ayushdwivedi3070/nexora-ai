import base64
import hashlib
import json
from cryptography.fernet import Fernet
from app.core.config import get_settings


def _get_fernet() -> Fernet:
    settings = get_settings()
    digest = hashlib.sha256(settings.secret_key.encode("utf-8")).digest()
    key = base64.urlsafe_b64encode(digest)
    return Fernet(key)


def encrypt_credentials(credentials: dict[str, str]) -> str | None:
    if not credentials:
        return None
    payload = json.dumps(credentials).encode("utf-8")
    return _get_fernet().encrypt(payload).decode("utf-8")


def decrypt_credentials(token: str | None) -> dict[str, str]:
    if not token:
        return {}
    raw = _get_fernet().decrypt(token.encode("utf-8"))
    return json.loads(raw.decode("utf-8"))


def sanitize_config(config: dict) -> dict:
    """Strip any accidental secret-like keys from non-secret config."""
    secret_keys = {"password", "token", "api_key", "secret", "authorization"}
    return {k: v for k, v in config.items() if k.lower() not in secret_keys}
