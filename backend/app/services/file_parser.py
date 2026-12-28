import csv
import io
import re
from pathlib import Path
from typing import Any
import openpyxl

MAX_UPLOAD_BYTES = 25 * 1024 * 1024  # 25 MB
MAX_INGEST_ROWS = 50_000
PREVIEW_LIMIT = 20

DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2})?)?")


def infer_value_type(val: Any) -> str:
    if val is None or val == "":
        return "null"
    if isinstance(val, bool):
        return "boolean"
    if isinstance(val, int):
        return "integer"
    if isinstance(val, float):
        return "float"
    s = str(val).strip()
    if s.lower() in {"true", "false"}:
        return "boolean"
    if re.fullmatch(r"-?\d+", s):
        return "integer"
    if re.fullmatch(r"-?\d+\.\d+", s):
        return "float"
    if DATE_RE.match(s):
        return "date"
    return "string"


def infer_column_schema(headers: list[str], rows: list[list[Any]]) -> list[dict[str, Any]]:
    schema = []
    for idx, col in enumerate(headers):
        observed_types: set[str] = set()
        nullable = False
        for row in rows[:200]:
            val = row[idx] if idx < len(row) else None
            t = infer_value_type(val)
            if t == "null":
                nullable = True
            else:
                observed_types.add(t)

        if not observed_types:
            inferred = "string"
        elif observed_types == {"integer"}:
            inferred = "integer"
        elif observed_types <= {"integer", "float"}:
            inferred = "float"
        elif len(observed_types) == 1:
            inferred = next(iter(observed_types))
        else:
            inferred = "string"

        schema.append(
            {
                "name": col,
                "inferred_type": inferred,
                "nullable": nullable,
                "is_inferred": True,
            }
        )
    return schema


def _sanitize_headers(raw_headers: list[Any], col_count: int) -> list[str]:
    headers: list[str] = []
    seen: dict[str, int] = {}
    for i in range(col_count):
        raw = raw_headers[i] if i < len(raw_headers) else None
        name = str(raw).strip() if raw is not None and str(raw).strip() else f"column_{i + 1}"
        if name in seen:
            seen[name] += 1
            name = f"{name}_{seen[name]}"
        else:
            seen[name] = 1
        headers.append(name[:120])
    return headers


def parse_csv_file(
    file_path: Path,
    *,
    has_header: bool = True,
    max_rows: int = MAX_INGEST_ROWS,
) -> dict[str, Any]:
    raw_bytes = file_path.read_bytes()
    if not raw_bytes.strip():
        raise ValueError("Uploaded CSV file is empty.")

    text = None
    for encoding in ("utf-8-sig", "utf-8", "latin-1"):
        try:
            text = raw_bytes.decode(encoding)
            break
        except UnicodeDecodeError:
            continue
    if text is None:
        raise ValueError("Unable to decode CSV file encoding.")

    sample = text[:8192]
    delimiter = ","
    try:
        dialect = csv.Sniffer().sniff(sample, delimiters=",;\t|")
        delimiter = dialect.delimiter
    except csv.Error:
        delimiter = ","

    reader = csv.reader(io.StringIO(text), delimiter=delimiter)
    all_rows = [row for row in reader if any(cell.strip() for cell in row)]
    if not all_rows:
        raise ValueError("CSV file contains no data rows.")

    warnings: list[str] = []
    if has_header:
        raw_headers = all_rows[0]
        data_rows = all_rows[1:]
    else:
        raw_headers = []
        data_rows = all_rows

    if not data_rows:
        raise ValueError("CSV file contains headers only and no data rows.")

    col_count = max(len(raw_headers), max((len(r) for r in data_rows[:200]), default=0))
    headers = _sanitize_headers(raw_headers, col_count)

    if len(data_rows) > max_rows:
        warnings.append(f"Row limit reached ({max_rows}); remaining rows were not ingested.")
        data_rows = data_rows[:max_rows]

    schema = infer_column_schema(headers, data_rows)
    records: list[dict[str, Any]] = []
    for row in data_rows:
        record = {headers[i]: (row[i] if i < len(row) else None) for i in range(col_count)}
        records.append(record)

    return {
        "sheets": [],
        "selected_sheet": None,
        "detected_delimiter": delimiter,
        "headers": headers,
        "schema": schema,
        "records": records,
        "warnings": warnings,
    }


def inspect_xlsx_sheets(file_path: Path) -> list[str]:
    wb = openpyxl.load_workbook(file_path, read_only=True, data_only=True)
    try:
        return list(wb.sheetnames)
    finally:
        wb.close()


def parse_xlsx_file(
    file_path: Path,
    *,
    sheet_name: str | None = None,
    has_header: bool = True,
    max_rows: int = MAX_INGEST_ROWS,
) -> dict[str, Any]:
    wb = openpyxl.load_workbook(file_path, read_only=True, data_only=True)
    try:
        sheets = list(wb.sheetnames)
        if not sheets:
            raise ValueError("Excel workbook contains no sheets.")
        target_sheet = sheet_name if sheet_name in sheets else sheets[0]
        ws = wb[target_sheet]

        raw_rows: list[list[Any]] = []
        for idx, row in enumerate(ws.iter_rows(values_only=True)):
            if any(cell is not None and str(cell).strip() != "" for cell in row):
                raw_rows.append(list(row))
            if idx >= max_rows + 1:
                break
    finally:
        wb.close()

    if not raw_rows:
        raise ValueError(f"Sheet '{target_sheet}' is empty.")

    warnings: list[str] = []
    if has_header:
        raw_headers = raw_rows[0]
        data_rows = raw_rows[1:]
    else:
        raw_headers = []
        data_rows = raw_rows

    if not data_rows:
        raise ValueError(f"Sheet '{target_sheet}' contains no data rows.")

    col_count = max(len(raw_headers), max((len(r) for r in data_rows[:200]), default=0))
    headers = _sanitize_headers(raw_headers, col_count)

    if len(data_rows) > max_rows:
        warnings.append(f"Row limit reached ({max_rows}); remaining rows were not ingested.")
        data_rows = data_rows[:max_rows]

    schema = infer_column_schema(headers, data_rows)
    records: list[dict[str, Any]] = []
    for row in data_rows:
        record: dict[str, Any] = {}
        for i in range(col_count):
            val = row[i] if i < len(row) else None
            if hasattr(val, "isoformat"):
                val = val.isoformat()
            record[headers[i]] = val
        records.append(record)

    return {
        "sheets": sheets,
        "selected_sheet": target_sheet,
        "detected_delimiter": None,
        "headers": headers,
        "schema": schema,
        "records": records,
        "warnings": warnings,
    }
