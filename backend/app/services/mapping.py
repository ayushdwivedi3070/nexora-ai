from typing import Any

CANONICAL_FIELDS: dict[str, dict[str, Any]] = {
    "order_id": {"required": True, "synonyms": ["order_id", "orderid", "order_no", "transaction_id"]},
    "order_date": {"required": True, "synonyms": ["order_date", "date", "created_at", "purchase_date"]},
    "customer_id": {"required": False, "synonyms": ["customer_id", "cust_id", "user_id", "buyer_id"]},
    "product_id": {"required": False, "synonyms": ["product_id", "sku", "item_id", "product_sku"]},
    "category": {"required": False, "synonyms": ["category", "product_category", "dept"]},
    "region": {"required": False, "synonyms": ["region", "country", "state", "market"]},
    "channel": {"required": False, "synonyms": ["channel", "sales_channel", "source"]},
    "quantity": {"required": False, "synonyms": ["quantity", "qty", "units", "units_sold"]},
    "unit_price": {"required": False, "synonyms": ["unit_price", "price", "item_price"]},
    "gross_revenue": {
        "required": False,
        "synonyms": ["gross_revenue", "gross_sales", "subtotal", "amount", "total_sales"],
    },
    "discount_amount": {"required": False, "synonyms": ["discount", "discount_amount", "promo_discount"]},
    "refund_amount": {"required": False, "synonyms": ["refund", "refund_amount", "return_amount"]},
    "cogs": {"required": False, "synonyms": ["cogs", "cost_of_goods", "unit_cost", "cost"]},
    "net_revenue": {"required": False, "synonyms": ["net_revenue", "net_sales"]},
}


def suggest_schema_mappings(schema: list[dict[str, Any]]) -> list[dict[str, Any]]:
    suggestions: list[dict[str, Any]] = []
    for col in schema:
        name = col["name"]
        norm = name.lower().strip().replace(" ", "_")
        matched: list[str] = []
        reason = None
        for canonical, spec in CANONICAL_FIELDS.items():
            if norm == canonical:
                matched = [canonical]
                reason = "Exact canonical name match"
                break
            if norm in spec["synonyms"]:
                matched.append(canonical)
                reason = f"Synonym match ({norm})"

        if len(matched) == 1:
            suggestions.append(
                {
                    "source_column": name,
                    "canonical_field": matched[0],
                    "confirmed": False,
                    "reason": reason,
                    "ambiguous": matched[0] == "net_revenue",
                }
            )
        elif len(matched) > 1:
            suggestions.append(
                {
                    "source_column": name,
                    "canonical_field": matched[0],
                    "confirmed": False,
                    "reason": f"Ambiguous match: {', '.join(matched)}",
                    "ambiguous": True,
                }
            )
        else:
            suggestions.append(
                {
                    "source_column": name,
                    "canonical_field": None,
                    "confirmed": False,
                    "reason": "Unmapped source column",
                    "ambiguous": False,
                }
            )
    return suggestions


def evaluate_net_revenue_readiness(
    mappings: list[dict[str, Any]],
    net_revenue_formula: str | None,
    net_revenue_confirmed: bool,
) -> dict[str, Any]:
    mapped_targets = {m["canonical_field"] for m in mappings if m.get("canonical_field") and m.get("confirmed")}
    unmapped_required = [
        f for f, spec in CANONICAL_FIELDS.items() if spec["required"] and f not in mapped_targets
    ]

    if "net_revenue" in mapped_targets:
        if net_revenue_confirmed:
            return {
                "unmapped_required": unmapped_required,
                "net_revenue_status": "available_direct",
                "net_revenue_formula": "Mapped directly from confirmed source column",
                "net_revenue_missing_inputs": [],
            }
        return {
            "unmapped_required": unmapped_required,
            "net_revenue_status": "confirmation_required",
            "net_revenue_formula": net_revenue_formula,
            "net_revenue_missing_inputs": ["Explicit confirmation of net_revenue definition"],
        }

    # Not directly mapped: check if required inputs + approved formula exist
    missing: list[str] = []
    if "gross_revenue" not in mapped_targets:
        missing.append("gross_revenue")
    if "discount_amount" not in mapped_targets and "refund_amount" not in mapped_targets:
        missing.append("discount_amount or refund_amount")
    if not net_revenue_formula or not net_revenue_confirmed:
        missing.append("approved net_revenue formula & confirmation")

    if not missing:
        return {
            "unmapped_required": unmapped_required,
            "net_revenue_status": "available_derived",
            "net_revenue_formula": net_revenue_formula,
            "net_revenue_missing_inputs": [],
        }

    return {
        "unmapped_required": unmapped_required,
        "net_revenue_status": "unavailable",
        "net_revenue_formula": net_revenue_formula,
        "net_revenue_missing_inputs": missing,
    }
