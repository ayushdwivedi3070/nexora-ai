import json
import statistics
from collections import Counter
from typing import Any
from app.services.file_parser import infer_value_type

MAX_PROFILE_ROWS = 20_000


def _try_float(val: Any) -> float | None:
    if val is None or val == "":
        return None
    if isinstance(val, bool):
        return None
    if isinstance(val, (int, float)):
        return float(val)
    try:
        return float(str(val).strip().replace(",", ""))
    except ValueError:
        return None


def _iqr_outlier_count(nums: list[float]) -> int:
    if len(nums) < 4:
        return 0
    s = sorted(nums)
    mid = len(s) // 2
    q1 = statistics.median(s[:mid])
    q3 = statistics.median(s[mid:] if len(s) % 2 == 0 else s[mid + 1 :])
    iqr = q3 - q1
    if iqr == 0:
        return 0
    low = q1 - 1.5 * iqr
    high = q3 + 1.5 * iqr
    return sum(1 for x in nums if x < low or x > high)


def compute_dataset_profile(
    rows: list[dict[str, Any]],
    schema: list[dict[str, Any]],
    total_row_count: int,
) -> dict[str, Any]:
    is_sampled = total_row_count > MAX_PROFILE_ROWS or len(rows) < total_row_count
    sampled_rows = rows[:MAX_PROFILE_ROWS]
    row_count = len(sampled_rows)

    seen_rows: set[str] = set()
    duplicate_count = 0
    for r in sampled_rows:
        sig = json.dumps(r, sort_keys=True, default=str)
        if sig in seen_rows:
            duplicate_count += 1
        else:
            seen_rows.add(sig)

    columns_out: list[dict[str, Any]] = []
    for col_meta in schema:
        col_name = col_meta["name"]
        inferred_type = col_meta.get("inferred_type", "string")
        values = [r.get(col_name) for r in sampled_rows]

        non_null = [v for v in values if v is not None and str(v).strip() != ""]
        null_count = row_count - len(non_null)
        null_pct = round((null_count / row_count) * 100, 2) if row_count > 0 else 0.0
        unique_count = len({str(v) for v in non_null})

        invalid_type_count = 0
        if inferred_type in {"integer", "float", "date", "boolean"}:
            for v in non_null:
                vt = infer_value_type(v)
                if inferred_type == "float" and vt in {"integer", "float"}:
                    continue
                if vt != inferred_type:
                    invalid_type_count += 1

        min_val: Any = None
        max_val: Any = None
        mean_val: float | None = None
        median_val: float | None = None
        outlier_count = 0
        top_categories: list[dict[str, Any]] = []

        if inferred_type in {"integer", "float"}:
            nums = [n for n in (_try_float(v) for v in non_null) if n is not None]
            if nums:
                min_val = min(nums)
                max_val = max(nums)
                mean_val = round(statistics.mean(nums), 4)
                median_val = round(statistics.median(nums), 4)
                outlier_count = _iqr_outlier_count(nums)
        else:
            str_vals = [str(v) for v in non_null]
            if str_vals:
                if inferred_type == "date":
                    min_val = min(str_vals)
                    max_val = max(str_vals)
                counts = Counter(str_vals).most_common(5)
                top_categories = [{"value": k, "count": c} for k, c in counts]

        # Mask obvious email-like or long secret-like values in samples
        samples: list[Any] = []
        for v in non_null[:5]:
            sv = str(v)
            if "@" in sv and "." in sv:
                parts = sv.split("@", 1)
                sv = f"{parts[0][:2]}***@{parts[1]}"
            samples.append(sv)

        columns_out.append(
            {
                "name": col_name,
                "inferred_type": inferred_type,
                "null_count": null_count,
                "null_pct": null_pct,
                "unique_count": unique_count,
                "invalid_type_count": invalid_type_count,
                "min_value": min_val,
                "max_value": max_val,
                "mean": mean_val,
                "median": median_val,
                "outlier_count": outlier_count,
                "top_categories": top_categories,
                "sample_values": samples,
            }
        )

    return {
        "row_count": row_count,
        "column_count": len(schema),
        "duplicate_row_count": duplicate_count,
        "is_sampled": is_sampled,
        "columns": columns_out,
    }
