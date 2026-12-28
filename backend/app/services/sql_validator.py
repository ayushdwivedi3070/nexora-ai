import re
import sqlite3
from typing import Any
import pandas as pd

DISALLOWED_SQL_KEYWORDS = {
    "insert",
    "update",
    "delete",
    "drop",
    "alter",
    "create",
    "replace",
    "truncate",
    "attach",
    "detach",
    "pragma",
    "vacuum",
    "grant",
    "revoke",
    "exec",
    "execute",
    "union",
}

MAX_SQL_ROWS = 100


def validate_readonly_sql(sql: str, allowed_tables: set[str] | None = None) -> str:
    cleaned = sql.strip()
    if not cleaned:
        raise ValueError("SQL query is empty.")
    if "--" in cleaned or "/*" in cleaned or "*/" in cleaned:
        raise ValueError("SQL comments are not permitted.")
    # Reject multiple statements
    stripped_semi = cleaned.rstrip(";").strip()
    if ";" in stripped_semi:
        raise ValueError("Multiple SQL statements are not permitted.")

    lowered = stripped_semi.lower()
    if not lowered.startswith("select "):
        raise ValueError("Only read-only SELECT statements are permitted.")

    tokens = set(re.findall(r"\b[a-z_]+\b", lowered))
    forbidden = tokens & DISALLOWED_SQL_KEYWORDS
    if forbidden:
        raise ValueError(f"Disallowed SQL keyword(s): {', '.join(sorted(forbidden))}")

    if allowed_tables is not None:
        from_matches = re.findall(r"\bfrom\s+([a-z_][a-z0-9_]*)", lowered)
        join_matches = re.findall(r"\bjoin\s+([a-z_][a-z0-9_]*)", lowered)
        referenced = set(from_matches + join_matches)
        disallowed_tables = referenced - allowed_tables
        if disallowed_tables:
            raise ValueError(f"Access to table(s) not permitted: {', '.join(sorted(disallowed_tables))}")

    return stripped_semi


def execute_sandboxed_readonly_sql(
    sql: str,
    rows: list[dict[str, Any]],
    table_name: str = "workspace_analytics",
) -> dict[str, Any]:
    validated = validate_readonly_sql(sql, allowed_tables={table_name})
    if not rows:
        return {"sql": validated, "columns": [], "rows": [], "row_count": 0}

    df = pd.DataFrame(rows)
    for col in df.columns:
        num = pd.to_numeric(df[col], errors="coerce")
        if num.notna().sum() == df[col].notna().sum() and df[col].notna().sum() > 0:
            df[col] = num

    conn = sqlite3.connect(":memory:")
    try:
        df.to_sql(table_name, conn, index=False, if_exists="replace")
        conn.execute("PRAGMA query_only = ON;")
        cur = conn.cursor()
        cur.execute(validated)
        columns = [desc[0] for desc in cur.description] if cur.description else []
        fetched = cur.fetchmany(MAX_SQL_ROWS)
        result_rows = [dict(zip(columns, r)) for r in fetched]
        return {
            "sql": validated,
            "columns": columns,
            "rows": result_rows,
            "row_count": len(result_rows),
        }
    finally:
        conn.close()
