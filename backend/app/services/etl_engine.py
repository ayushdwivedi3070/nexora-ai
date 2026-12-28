import ast
import operator
from collections import defaultdict, deque
from typing import Any
from app.services.profiling import _try_float

SAFE_BIN_OPS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
}
SAFE_CMP_OPS = {
    ast.Eq: operator.eq,
    ast.NotEq: operator.ne,
    ast.Lt: operator.lt,
    ast.LtE: operator.le,
    ast.Gt: operator.gt,
    ast.GtE: operator.ge,
}


def safe_eval_expression(expr: str, row: dict[str, Any]) -> Any:
    """Evaluate a restricted arithmetic/boolean expression without eval()."""
    tree = ast.parse(expr, mode="eval")

    def _eval(node: ast.AST) -> Any:
        if isinstance(node, ast.Expression):
            return _eval(node.body)
        if isinstance(node, ast.Constant):
            return node.value
        if isinstance(node, ast.Name):
            if node.id not in row:
                raise ValueError(f"Unknown column '{node.id}' in expression")
            val = row[node.id]
            num = _try_float(val)
            return num if num is not None else val
        if isinstance(node, ast.UnaryOp) and isinstance(node.op, ast.USub):
            return -float(_eval(node.operand))
        if isinstance(node, ast.BinOp) and type(node.op) in SAFE_BIN_OPS:
            left = float(_eval(node.left) or 0)
            right = float(_eval(node.right) or 0)
            if isinstance(node.op, ast.Div) and right == 0:
                return None
            return SAFE_BIN_OPS[type(node.op)](left, right)
        if isinstance(node, ast.Compare) and len(node.ops) == 1 and len(node.comparators) == 1:
            op_type = type(node.ops[0])
            if op_type not in SAFE_CMP_OPS:
                raise ValueError("Unsupported comparison operator")
            left = _eval(node.left)
            right = _eval(node.comparators[0])
            return SAFE_CMP_OPS[op_type](left, right)
        raise ValueError(f"Disallowed expression syntax: {type(node).__name__}")

    return _eval(tree)


def topological_sort_pipeline(nodes: list[dict[str, Any]], edges: list[dict[str, str]]) -> list[dict[str, Any]]:
    if not nodes:
        raise ValueError("Pipeline must contain at least one node.")

    node_map = {n["id"]: n for n in nodes}
    in_degree: dict[str, int] = {n["id"]: 0 for n in nodes}
    adj: dict[str, list[str]] = defaultdict(list)

    for edge in edges:
        src, tgt = edge["source"], edge["target"]
        if src not in node_map or tgt not in node_map:
            raise ValueError(f"Edge references unknown node: {src} -> {tgt}")
        adj[src].append(tgt)
        in_degree[tgt] += 1

    queue = deque([nid for nid, deg in in_degree.items() if deg == 0])
    ordered: list[dict[str, Any]] = []
    while queue:
        curr = queue.popleft()
        ordered.append(node_map[curr])
        for nxt in adj[curr]:
            in_degree[nxt] -= 1
            if in_degree[nxt] == 0:
                queue.append(nxt)

    if len(ordered) != len(nodes):
        raise ValueError("Pipeline contains a cycle. Cycles are not permitted.")

    return ordered


def execute_pipeline_graph(
    ordered_nodes: list[dict[str, Any]],
    edges: list[dict[str, str]],
    source_loader: Any,
    preview_node_id: str | None = None,
) -> dict[str, Any]:
    parents: dict[str, list[str]] = defaultdict(list)
    for e in edges:
        parents[e["target"]].append(e["source"])

    node_outputs: dict[str, list[dict[str, Any]]] = {}
    node_stats: list[dict[str, Any]] = []
    rejected_samples: list[dict[str, Any]] = []
    total_rejected = 0
    destination_outputs: list[dict[str, Any]] = []

    for node in ordered_nodes:
        nid = node["id"]
        ntype = node["type"]
        cfg = node.get("config", {})
        in_ids = parents.get(nid, [])
        rows = [dict(r) for r in node_outputs[in_ids[0]]] if in_ids else []
        rows_in = len(rows)

        if ntype == "source":
            dataset_id = cfg.get("dataset_id")
            if not dataset_id:
                raise ValueError(f"Source node '{node['label']}' requires dataset_id")
            rows = source_loader(dataset_id)
            rows_in = len(rows)
        elif ntype == "select_columns":
            cols = cfg.get("columns", [])
            if cols:
                rows = [{c: r.get(c) for c in cols} for r in rows]
        elif ntype == "filter":
            expr = cfg.get("expression", "")
            if expr:
                rows = [r for r in rows if bool(safe_eval_expression(expr, r))]
        elif ntype == "clean":
            if cfg.get("trim_whitespace", True):
                rows = [
                    {k: (v.strip() if isinstance(v, str) else v) for k, v in r.items()}
                    for r in rows
                ]
            if cfg.get("drop_duplicates", False):
                seen: set[str] = set()
                deduped = []
                for r in rows:
                    key = str(sorted(r.items()))
                    if key not in seen:
                        seen.add(key)
                        deduped.append(r)
                rows = deduped
        elif ntype == "type_conversion":
            col = cfg.get("column")
            target_type = cfg.get("target_type", "float")
            if col:
                for r in rows:
                    v = r.get(col)
                    if target_type == "float":
                        r[col] = _try_float(v)
                    elif target_type == "integer":
                        fv = _try_float(v)
                        r[col] = int(fv) if fv is not None else None
                    elif target_type == "string":
                        r[col] = "" if v is None else str(v)
        elif ntype == "join":
            if len(in_ids) < 2:
                raise ValueError(f"Join node '{node['label']}' requires two parent inputs")
            right_rows = node_outputs[in_ids[1]]
            left_key = cfg.get("left_key")
            right_key = cfg.get("right_key", left_key)
            if not left_key:
                raise ValueError(f"Join node '{node['label']}' requires left_key")
            right_idx: dict[Any, dict[str, Any]] = {rr.get(right_key): rr for rr in right_rows}
            joined = []
            for lr in rows:
                match = right_idx.get(lr.get(left_key))
                if match:
                    merged = {**lr, **{k: v for k, v in match.items() if k != right_key}}
                    joined.append(merged)
            rows = joined
        elif ntype == "aggregate":
            group_by = cfg.get("group_by", [])
            agg_col = cfg.get("agg_column")
            agg_fn = cfg.get("agg_fn", "sum")
            groups: dict[tuple, list[dict[str, Any]]] = defaultdict(list)
            for r in rows:
                key = tuple(r.get(g) for g in group_by)
                groups[key].append(r)
            agg_rows = []
            for key, grp in groups.items():
                out = {g: key[i] for i, g in enumerate(group_by)}
                if agg_fn == "count":
                    out["count"] = len(grp)
                elif agg_col:
                    nums = [n for n in (_try_float(x.get(agg_col)) for x in grp) if n is not None]
                    out[f"{agg_fn}_{agg_col}"] = (
                        sum(nums) if agg_fn == "sum" else (sum(nums) / len(nums) if nums else 0)
                    )
                agg_rows.append(out)
            rows = agg_rows
        elif ntype == "calculated_field":
            out_col = cfg.get("output_column")
            expr = cfg.get("expression")
            if not out_col or not expr:
                raise ValueError(f"Calculated field node '{node['label']}' requires output_column and expression")
            for r in rows:
                r[out_col] = safe_eval_expression(expr, r)
        elif ntype == "validation":
            req_col = cfg.get("not_null_column")
            if req_col:
                valid_rows = []
                for idx, r in enumerate(rows):
                    val = r.get(req_col)
                    if val is None or str(val).strip() == "":
                        total_rejected += 1
                        if len(rejected_samples) < 20:
                            rejected_samples.append({"node": node["label"], "row_index": idx, "row": r})
                    else:
                        valid_rows.append(r)
                rows = valid_rows
        elif ntype == "destination":
            destination_outputs.append(
                {
                    "name": cfg.get("dataset_name", node["label"]),
                    "layer": cfg.get("layer", "silver"),
                    "rows": rows,
                }
            )

        node_outputs[nid] = rows
        node_stats.append(
            {
                "node_id": nid,
                "label": node["label"],
                "type": ntype,
                "rows_in": rows_in,
                "rows_out": len(rows),
            }
        )
        if preview_node_id and nid == preview_node_id:
            return {
                "preview_rows": rows[:25],
                "node_stats": node_stats,
                "rows_rejected": total_rejected,
                "rejected_samples": rejected_samples,
                "destination_outputs": [],
            }

    return {
        "preview_rows": [],
        "node_stats": node_stats,
        "rows_rejected": total_rejected,
        "rejected_samples": rejected_samples,
        "destination_outputs": destination_outputs,
    }
