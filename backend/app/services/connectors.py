import ipaddress
import socket
from typing import Any
from urllib.parse import urlparse
import httpx
import psycopg


def validate_public_url(url: str) -> str:
    """Prevent SSRF by blocking non-HTTP schemes, localhost, and private/link-local IPs."""
    parsed = urlparse(url.strip())
    if parsed.scheme not in {"http", "https"}:
        raise ValueError("Only http and https URLs are permitted.")
    hostname = parsed.hostname
    if not hostname:
        raise ValueError("URL must include a valid hostname.")

    lowered = hostname.lower()
    if lowered in {"localhost", "127.0.0.1", "::1", "0.0.0.0", "169.254.169.254"}:
        raise ValueError("Access to localhost or metadata endpoints is blocked.")

    try:
        addr_info = socket.getaddrinfo(hostname, parsed.port or (443 if parsed.scheme == "https" else 80))
    except socket.gaierror as exc:
        raise ValueError(f"Unable to resolve hostname '{hostname}': {exc}") from exc

    for _, _, _, _, sockaddr in addr_info:
        ip_str = sockaddr[0]
        ip_obj = ipaddress.ip_address(ip_str)
        if (
            ip_obj.is_private
            or ip_obj.is_loopback
            or ip_obj.is_link_local
            or ip_obj.is_multicast
            or ip_obj.is_reserved
        ):
            raise ValueError("Access to private or internal network addresses is blocked.")

    return url.strip()


def test_postgresql_connection(config: dict[str, Any], credentials: dict[str, str]) -> tuple[bool, str, list[str]]:
    host = str(config.get("host", "")).strip()
    port = int(config.get("port", 5432))
    database = str(config.get("database", "")).strip()
    username = str(credentials.get("username", config.get("username", ""))).strip()
    password = credentials.get("password", "")
    sslmode = str(config.get("sslmode", "prefer"))

    if not host or not database or not username:
        return False, "Host, database, and username are required for PostgreSQL connections.", []

    try:
        with psycopg.connect(
            host=host,
            port=port,
            dbname=database,
            user=username,
            password=password,
            sslmode=sslmode,
            connect_timeout=5,
        ) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT table_schema || '.' || table_name
                    FROM information_schema.tables
                    WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
                    ORDER BY 1
                    LIMIT 50
                    """
                )
                tables = [row[0] for row in cur.fetchall()]
        return True, f"Connected successfully. Discovered {len(tables)} table(s)/view(s).", tables
    except Exception as exc:
        return False, f"PostgreSQL connection failed: {type(exc).__name__}", []


def test_mysql_connection(config: dict[str, Any], credentials: dict[str, str]) -> tuple[bool, str, list[str]]:
    return (
        False,
        "MySQL driver (pymysql) is not installed in this environment. Install pymysql to enable MySQL sync.",
        [],
    )


def test_rest_api_connection(config: dict[str, Any], credentials: dict[str, str]) -> tuple[bool, str, list[str]]:
    base_url = str(config.get("base_url", "")).strip()
    endpoint = str(config.get("endpoint", "")).strip()
    full_url = f"{base_url.rstrip('/')}/{endpoint.lstrip('/')}" if endpoint else base_url
    if not full_url:
        return False, "Base URL is required for REST API connections.", []

    try:
        safe_url = validate_public_url(full_url)
    except ValueError as exc:
        return False, f"URL rejected by security policy: {exc}", []

    headers: dict[str, str] = {"Accept": "application/json"}
    if credentials.get("bearer_token"):
        headers["Authorization"] = f"Bearer {credentials['bearer_token']}"
    elif credentials.get("api_key"):
        header_name = str(config.get("api_key_header", "X-API-Key"))
        headers[header_name] = credentials["api_key"]

    try:
        with httpx.Client(timeout=8.0, follow_redirects=False) as client:
            resp = client.get(safe_url, headers=headers)
        if resp.status_code >= 400:
            return False, f"REST endpoint returned HTTP {resp.status_code}.", []
        return True, f"REST endpoint reachable (HTTP {resp.status_code}).", [endpoint or "/"]
    except Exception as exc:
        return False, f"REST connection failed: {type(exc).__name__}", []
