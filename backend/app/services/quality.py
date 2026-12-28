import json
import re
from typing import Any
from app.services.file_parser import infer_value_type
from app.services.profiling import _try_float


def evaluate_quality_rules(
    rules: list[Any],
    rows: list[dict[str, Any]],
) -> dict[str, Any]:
    passed_count = 0
    failed_count = 0
    warning_count = 0
    not_evaluated_count = 0
    results: list[dict[str, Any]] = []

    for rule in rules:
        col = rule.column_name
        rtype = rule.rule_type
        cfg = json.loads(rule.config_json) if rule.config_json else {}

        if not rows or col not in rows[0]:
            not_evaluated_count += 1
            results.append(
                {
                    "rule_id": rule.id,
                    "name": rule.name,
                    "status": "not_evaluated",
                    "failed_rows": 0,
                    "reason": f"Column '{col}' not found in dataset.",
                }
            )
            continue

        failing_indices: list[int] = []

        if rtype == "not_null":
            for idx, r in enumerate(rows):
                v = r.get(col)
                if v is None or str(v).strip() == "":
                    failing_indices.append(idx)
        elif rtype == "unique":
            seen: set[str] = set()
            for idx, r in enumerate(rows):
                v = r.get(col)
                if v is None or str(v).strip() == "":
                    continue
                sv = str(v)
                if sv in seen:
                    failing_indices.append(idx)
                else:
                    seen.add(sv)
        elif rtype == "data_type":
            expected = str(cfg.get("expected_type", "string"))
            for idx, r in enumerate(rows):
                v = r.get(col)
                if v is None or str(v).strip() == "":
                    continue
                vt = infer_value_type(v)
                if expected == "float" and vt in {"integer", "float"}:
                    continue
                if vt != expected:
                    failing_indices.append(idx)
        elif rtype == "range":
            min_v = cfg.get("min")
            max_v = cfg.get("max")
            for idx, r in enumerate(rows):
                num = _try_float(r.get(col))
                if num is None:
                    failing_indices.append(idx)
                    continue
                if min_v is not None and num < float(min_v):
                    failing_indices.append(idx)
                elif max_v is not None and num > float(max_v):
                    failing_indices.append(idx)
        elif rtype == "allowed_values":
            allowed = {str(x) for x in cfg.get("values", [])}
            for idx, r in enumerate(rows):
                v = r.get(col)
                if v is not None and str(v) not in allowed:
                    failing_indices.append(idx)
        elif rtype == "regex":
            pattern = re.compile(str(cfg.get("pattern", ".*")))
            for idx, r in enumerate(rows):
                v = r.get(col)
                if v is not None and not pattern.match(str(v)):
                    failing_indices.append(idx)
        elif rtype == "date_valid":
            for idx, r in enumerate(rows):
                v = r.get(col)
                if v is None or infer_value_type(v) != "date":
                    failing_indices.append(idx)

        if failing_indices:
            if rule.severity == "warning":
                warning_count += 1
                status = "warning"
            else:
                failed_count += 1
                status = "failed"
        else:
            passed_count += 1
            status = "passed"

        results.append(
            {
                "rule_id": rule.id,
                "name": rule.name,
                "column_name": col,
                "rule_type": rtype,
                "severity": rule.severity,
                "status": status,
                "failed_rows": len(failing_indices),
                "sample_row_indices": failing_indices[:10],
            }
        )

    return {
        "passed_count": passed_count,
        "failed_count": failed_count,
        "warning_count": warning_count,
        "not_evaluated_count": not_evaluated_count,
        "results": results,
    }
