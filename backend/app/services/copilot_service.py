import difflib
import json
import os
import re
from typing import Any
from sqlalchemy.orm import Session
from app.models.etl import DatasetProfile, QualityRun
from app.models.ml import MlModelVersion
from app.services.analytics_engine import build_analytics_dashboard, load_mapped_workspace_data
from app.services.profiling import compute_dataset_profile
from app.services.semantic_metrics import ensure_default_metrics
from app.services.sql_validator import execute_sandboxed_readonly_sql

HINGLISH_MARKERS = {
    "kya", "tum", "hindi", "samjhte", "samajte", "samajh", "kitna", "kitni", "kitne",
    "batao", "dikhao", "mera", "meri", "humara", "sabse", "zyada", "jyada", "kam",
    "kaun", "kyu", "kyun", "kaise", "hai", "hain", "tha", "the", "kul", "becha",
    "munafa", "grahak", "poora", "chhoot", "wapas", "aur", "mein", "me", "ko", "se",
}

METRIC_SYNONYMS: dict[str, list[str]] = {
    "net_revenue": ["net revenue", "net sales", "net", "shuddh kamai"],
    "gross_revenue": ["gross revenue", "gross sales", "revenue", "total sales", "sales", "kamai", "bikri"],
    "orders": ["orders", "order", "oder", "odrs", "ordr", "total orders", "kitne order"],
    "units_sold": ["units sold", "unit sold", "unit", "units", "quantity", "qty", "items sold"],
    "aov": ["aov", "average order value", "avg order", "average order"],
    "discounts": ["discounts", "discount", "promo", "chhoot"],
    "refunds": ["refunds", "refund", "returns", "return", "wapas", "wapsi"],
    "gross_profit": ["gross profit", "profit", "munafa", "faida"],
    "gross_margin_pct": ["gross margin", "margin", "profit margin"],
    "active_customers": ["active customers", "customers", "customer", "buyers", "grahak", "clients"],
}


def _detect_language(text: str) -> str:
    if re.search(r"[\u0900-\u097F]", text):
        return "hi"
    tokens = set(re.findall(r"[a-z]+", text.lower()))
    if len(tokens & HINGLISH_MARKERS) >= 1:
        return "hinglish"
    return "en"


def _fuzzy_match_metric(q: str) -> str | None:
    for key, aliases in METRIC_SYNONYMS.items():
        for alias in aliases:
            if alias in q:
                return key

    words = re.findall(r"[a-z_]+", q)
    all_aliases = [(alias, key) for key, aliases in METRIC_SYNONYMS.items() for alias in aliases if " " not in alias]
    alias_words = [a[0] for a in all_aliases]
    for w in words:
        if len(w) < 3:
            continue
        matches = difflib.get_close_matches(w, alias_words, n=1, cutoff=0.72)
        if matches:
            matched_alias = matches[0]
            return next(key for a, key in all_aliases if a == matched_alias)
    return None


def _fmt_metric_val(m: dict[str, Any]) -> str:
    if m["status"] != "available" or m["value"] is None:
        return "Unavailable"
    if m["unit"] == "currency":
        return f"${m['value']:,.2f}"
    if m["unit"] == "percent":
        return f"{m['value']:.2f}%"
    return f"{m['value']:,.0f}"


def get_copilot_provider_status() -> dict[str, Any]:
    api_key = os.getenv("LLM_API_KEY", "").strip()
    provider = os.getenv("LLM_PROVIDER", "").strip()
    if api_key and provider:
        return {
            "provider": provider,
            "external_llm_configured": True,
            "mode": "hybrid_llm_and_semantic_tools",
            "note": f"External LLM provider ({provider}) configured; all data answers use governed semantic tools.",
        }
    return {
        "provider": "nexora-multilingual-semantic-engine",
        "external_llm_configured": False,
        "mode": "semantic_tool_mode",
        "note": "Multilingual Semantic Engine active (supports English, Hindi/Hinglish, typo-tolerant matching, and validated read-only SQL).",
    }


def answer_copilot_question(
    db: Session,
    organization_id: str,
    workspace_id: str,
    question: str,
) -> dict[str, Any]:
    raw_q = question.strip()
    q = raw_q.lower()
    lang = _detect_language(raw_q)
    is_hi = lang in {"hi", "hinglish"}
    tool_calls: list[dict[str, Any]] = []

    dash = build_analytics_dashboard(db, organization_id, workspace_id)
    loaded = load_mapped_workspace_data(db, organization_id, workspace_id)
    metrics = ensure_default_metrics(db, organization_id, workspace_id)

    # 0. Greeting / Capability question (e.g., "kya tum hindi samjte", "hello", "who are you")
    if re.search(r"\b(hello|hi|hey|namaste|hindi|samjhte|samajte|samajh|who are you|help)\b", q):
        if not any(w in q for w in ("revenue", "order", "oder", "unit", "profit", "category", "region", "quality", "model", "forecast")):
            tool_calls.append({"tool": "search_metric_definitions", "status": "ok"})
            ds_name = dash["dataset_name"] or "your workspace"
            if is_hi:
                return {
                    "content": (
                        f"Haan bilkul! Main **English, Hindi aur Hinglish** teeno samajhta hoon aur typos (jaise `oder` ya `unit`) bhi handle kar leta hoon.\n\n"
                        f"Abhi main aapke dataset **{ds_name}** se judi kisi bhi cheez ka detailed jawab de sakta hoon:\n"
                        "• **Business KPIs:** Gross/Net Revenue, Orders, Units Sold, AOV, Gross Profit, Discounts, Refunds\n"
                        "• **Breakdowns:** Category, Region, Channel, aur Top Products (live read-only SQL ke saath)\n"
                        "• **Data Quality & ML:** Duplicate/Null summary aur trained forecasting models\n\n"
                        "Aap poochh sakte hain: *\"Kitne orders aaye?\"*, *\"Poora summary dikhao\"*, ya *\"Sabse zyada revenue kis category se aaya?\"*"
                    ),
                    "evidence": {
                        "dataset_name": dash["dataset_name"],
                        "assumptions_limitations": ["All quantitative answers are computed strictly from governed workspace data."],
                    },
                    "tool_calls": tool_calls,
                }
            return {
                "content": (
                    f"Yes! I am **NEXORA AI Copilot**. I understand **English, Hindi, and Hinglish** (including typos) and answer using your live governed data in **{ds_name}**.\n\n"
                    "You can ask me about:\n"
                    "• **KPIs:** Revenue, Net Revenue, Orders, Units Sold, AOV, Gross Profit, Discounts, Refunds\n"
                    "• **Breakdowns:** Category, Region, Channel, or Top Products (via validated read-only SQL)\n"
                    "• **Data Quality & ML:** Profiling issues, quality rules, and trained forecasting models\n\n"
                    "Try asking: *\"Give me a full executive summary\"* or *\"Which region had the highest revenue?\"*"
                ),
                "evidence": {
                    "dataset_name": dash["dataset_name"],
                    "assumptions_limitations": ["All quantitative answers are computed strictly from governed workspace data."],
                },
                "tool_calls": tool_calls,
            }

    # 1. Data quality summary (with live scan even if Profiler wasn't manually clicked)
    if any(w in q for w in ("quality", "null", "duplicate", "profile", "clean", "missing", "error", "hisab", "kahrab", "kharab")):
        tool_calls.append({"tool": "get_data_quality_summary", "status": "ok"})
        ds = loaded["dataset"]
        if not ds:
            return {
                "content": (
                    "Abhi is workspace mein koi dataset upload nahi hua hai. Pehle **Data Sources** mein CSV ya Excel file upload karein."
                    if is_hi
                    else "No datasets have been ingested in this workspace yet. Upload a CSV or Excel file in **Data Sources** first."
                ),
                "evidence": {"assumptions_limitations": ["No dataset available in workspace."]},
                "tool_calls": tool_calls,
            }
        prof = (
            db.query(DatasetProfile)
            .filter(DatasetProfile.dataset_id == ds.id, DatasetProfile.organization_id == organization_id)
            .order_by(DatasetProfile.created_at.desc())
            .first()
        )
        qrun = (
            db.query(QualityRun)
            .filter(QualityRun.dataset_id == ds.id, QualityRun.organization_id == organization_id)
            .order_by(QualityRun.created_at.desc())
            .first()
        )
        live_prof = None
        if not prof and loaded["rows"]:
            schema = json.loads(ds.schema_json)
            live_prof = compute_dataset_profile(loaded["rows"], schema, ds.row_count)

        dup_count = prof.duplicate_row_count if prof else (live_prof["duplicate_row_count"] if live_prof else 0)
        null_cols = (
            [c for c in json.loads(prof.profile_json) if c["null_count"] > 0]
            if prof
            else ([c for c in live_prof["columns"] if c["null_count"] > 0] if live_prof else [])
        )

        if is_hi:
            lines = [
                f"**{ds.name}** ki Data Quality ka poora hisab:",
                f"• **Kul Records:** {ds.row_count:,} rows aur {ds.column_count} columns",
                f"• **Duplicate Rows:** {dup_count} exact duplicate row(s) mile",
                (
                    "• **Missing / Null Values:** " + ", ".join(f"`{c['name']}` ({c['null_count']} missing)" for c in null_cols)
                    if null_cols
                    else "• **Missing / Null Values:** Kisi bhi column mein missing value nahi mili"
                ),
            ]
            if qrun:
                lines.append(f"• **Quality Rules:** {qrun.passed_count} pass, {qrun.failed_count} fail, {qrun.warning_count} warnings")
            else:
                lines.append("• **Quality Rules:** Abhi koi rule run nahi hua — **Data Engineering** mein rule add karke run kar sakte hain.")
        else:
            lines = [
                f"**Data Quality Report — {ds.name}**",
                f"• **Total Records:** {ds.row_count:,} rows across {ds.column_count} columns",
                f"• **Duplicate Rows:** {dup_count} exact duplicate row(s) detected",
                (
                    "• **Missing Values:** " + ", ".join(f"`{c['name']}` ({c['null_count']} null)" for c in null_cols)
                    if null_cols
                    else "• **Missing Values:** No null values detected across columns"
                ),
            ]
            if qrun:
                lines.append(f"• **Quality Rules:** {qrun.passed_count} passed, {qrun.failed_count} failed, {qrun.warning_count} warnings")

        return {
            "content": "\n".join(lines),
            "evidence": {
                "dataset_name": ds.name,
                "data_freshness_at": ds.last_ingested_at.isoformat() if ds.last_ingested_at else None,
                "assumptions_limitations": ["Computed from the most recently ingested dataset in this workspace."],
            },
            "tool_calls": tool_calls,
        }

    # 2. ML models / forecast
    if any(w in q for w in ("forecast", "model", "predict", "ml", "machine learning")):
        tool_calls.append({"tool": "get_ml_models_summary", "status": "ok"})
        models = (
            db.query(MlModelVersion)
            .filter(MlModelVersion.workspace_id == workspace_id, MlModelVersion.organization_id == organization_id)
            .order_by(MlModelVersion.created_at.desc())
            .limit(5)
            .all()
        )
        if not models:
            return {
                "content": (
                    "Abhi is workspace mein koi ML model train nahi hua hai. **AI & ML** tab mein jaakar readiness check karein aur model train karein."
                    if is_hi
                    else "No ML models have been trained in this workspace yet. Visit **AI & ML** to check dataset readiness and train a baseline + candidate model."
                ),
                "evidence": {"assumptions_limitations": ["No registered model versions found."]},
                "tool_calls": tool_calls,
            }
        rows = [
            {
                "name": m.name,
                "version": m.version,
                "algorithm": m.algorithm,
                "status": m.approval_status,
                "metrics": json.loads(m.metrics_json),
            }
            for m in models
        ]
        return {
            "content": (
                f"**ML Model Registry Summary**\n"
                f"• Registered models: **{len(models)}**\n"
                f"• Latest model: **{models[0].name} v{models[0].version}** (`{models[0].algorithm}`, status: `{models[0].approval_status}`)\n"
                f"• Metrics: `{json.dumps(rows[0]['metrics'])}`"
            ),
            "evidence": {
                "table_rows": rows,
                "assumptions_limitations": ["Model outputs are estimates based on historical data, not observed facts."],
            },
            "tool_calls": tool_calls,
        }

    # 3. Check if workspace has mapped data
    if not dash["dataset_id"]:
        tool_calls.append({"tool": "query_analytics_dashboard", "status": "empty"})
        return {
            "content": (
                "Abhi koi dataset mapped nahi hai. Pehle **Data Sources** mein file upload karein aur **Data Engineering → Schema Mapping** mein columns confirm karein."
                if is_hi
                else "No dataset has a confirmed schema mapping in this workspace yet. Upload data in **Data Sources** and confirm mappings in **Data Engineering**."
            ),
            "evidence": {"assumptions_limitations": ["No mapped dataset available."]},
            "tool_calls": tool_calls,
        }

    tool_calls.append({"tool": "query_analytics_dashboard", "status": "ok"})
    kpis = {k["metric_key"]: k for k in dash["kpis"]}

    # 3b. Business Profitability & Health Assessment
    if any(w in q for w in ("profitable", "profitability", "loss", "kaisa chal", "business health", "fayde", "nuksan")):
        gp = kpis.get("gross_profit", {})
        gm = kpis.get("gross_margin_pct", {})
        gr = kpis.get("gross_revenue", {})
        nr = kpis.get("net_revenue", {})
        disc = kpis.get("discounts", {})
        ref = kpis.get("refunds", {})
        if gp.get("status") != "available":
            return {
                "content": (
                    f"**{dash['dataset_name']}** mein profitability check karne ke liye `cogs` aur `gross_revenue` mapped hona zaroori hai (abhi missing: {', '.join(gp.get('missing_dependencies', ['cogs']))})."
                    if is_hi
                    else f"Cannot evaluate profitability yet for **{dash['dataset_name']}** because `cogs` or `gross_revenue` is missing."
                ),
                "evidence": {"dataset_name": dash["dataset_name"], "assumptions_limitations": ["Requires confirmed gross_revenue and cogs mappings."]},
                "tool_calls": tool_calls,
            }
        is_profitable = (gp["value"] or 0) > 0
        top_cat = dash["by_category"][0]["dimension"] if dash["by_category"] else "N/A"
        if is_hi:
            content = (
                f"{'Haan, aapka business abhi **gross-profitable** hai!' if is_profitable else 'Abhi business gross loss mein dikh raha hai.'}\n\n"
                f"**{dash['dataset_name']} Financial Breakdown ({dash['record_count']} records):**\n"
                f"• **Gross Revenue:** {_fmt_metric_val(gr)}\n"
                f"• **Net Revenue:** {_fmt_metric_val(nr)}\n"
                f"• **Gross Profit:** {_fmt_metric_val(gp)} (**Margin:** {_fmt_metric_val(gm)})\n"
                f"• **Discounts & Refunds:** {_fmt_metric_val(disc)} discounts, {_fmt_metric_val(ref)} refunds\n"
                f"• **Sabse bada contributor:** **{top_cat}** category\n\n"
                "Note: Yeh **Gross Profit** (Revenue − COGS) hai. True **Net Profit** nikalne ke liye operating expenses (rent, salaries, marketing) ka data bhi connect karna hoga."
            )
        else:
            content = (
                f"{'Yes, your business is currently **gross-profitable**.' if is_profitable else 'The business is currently operating at a gross loss.'}\n\n"
                f"**Financial Breakdown ({dash['dataset_name']}):**\n"
                f"• **Gross Revenue:** {_fmt_metric_val(gr)}\n"
                f"• **Net Revenue:** {_fmt_metric_val(nr)}\n"
                f"• **Gross Profit:** {_fmt_metric_val(gp)} (**Margin:** {_fmt_metric_val(gm)})\n"
                f"• **Deductions:** {_fmt_metric_val(disc)} in discounts, {_fmt_metric_val(ref)} in refunds\n"
                f"• **Top Category:** **{top_cat}**\n\n"
                "Note: This reflects **Gross Profit** (Revenue − COGS). Operating expenses are not mapped, so Net Profit is not yet computed."
            )
        return {
            "content": content,
            "evidence": {
                "dataset_name": dash["dataset_name"],
                "data_freshness_at": dash["data_freshness_at"].isoformat() if dash["data_freshness_at"] else None,
                "table_rows": dash["by_category"],
                "suggested_followups": (
                    ["Sabse zyada revenue kis category se aaya?", "Jan vs Feb compare karo", "Data quality kya hisab hai?"]
                    if is_hi
                    else ["Which category contributed most?", "Compare Jan vs Feb performance", "Summarize data quality"]
                ),
                "assumptions_limitations": ["Gross Profit excludes operating expenses unless expense data is connected."],
            },
            "tool_calls": tool_calls,
        }

    # 3c. Period / Trend Comparison ("compare", "vs", "trend", "growth", "jan", "feb")
    if any(w in q for w in ("compare", "vs", "trend", "growth", "badha", "ghata", "jan", "feb", "month")):
        ts = dash.get("time_series", [])
        if len(ts) >= 2:
            mid = len(ts) // 2
            first_half = ts[:mid]
            second_half = ts[mid:]
            rev1 = sum((p.get("gross_revenue") or 0.0) for p in first_half)
            rev2 = sum((p.get("gross_revenue") or 0.0) for p in second_half)
            delta = rev2 - rev1
            pct = (delta / rev1 * 100) if rev1 > 0 else 0.0
            direction = "growth" if delta >= 0 else "decline"
            content = (
                f"**Trend & Period Comparison ({dash['dataset_name']})**\n"
                f"• **Earlier Period ({first_half[0]['date']} → {first_half[-1]['date']}):** ${rev1:,.2f}\n"
                f"• **Recent Period ({second_half[0]['date']} → {second_half[-1]['date']}):** ${rev2:,.2f}\n"
                f"• **Net Change:** {'+' if delta >= 0 else ''}${delta:,.2f} ({'+' if pct >= 0 else ''}{pct:.1f}% {direction})"
                if not is_hi
                else f"**Trend aur Period Comparison ({dash['dataset_name']})**\n"
                f"• **Pichhla Period ({first_half[0]['date']} → {first_half[-1]['date']}):** ${rev1:,.2f}\n"
                f"• **Haal ka Period ({second_half[0]['date']} → {second_half[-1]['date']}):** ${rev2:,.2f}\n"
                f"• **Badlav:** {'+' if delta >= 0 else ''}${delta:,.2f} ({'+' if pct >= 0 else ''}{pct:.1f}%)"
            )
            return {
                "content": content,
                "evidence": {
                    "dataset_name": dash["dataset_name"],
                    "table_rows": [
                        {"period": f"{first_half[0]['date']} to {first_half[-1]['date']}", "gross_revenue": round(rev1, 2)},
                        {"period": f"{second_half[0]['date']} to {second_half[-1]['date']}", "gross_revenue": round(rev2, 2)},
                    ],
                    "suggested_followups": (
                        ["Sabse zyada revenue kis category se aaya?", "Kya business profitable hai?"]
                        if is_hi
                        else ["Which category contributed most?", "Is the business profitable?"]
                    ),
                    "assumptions_limitations": ["Split chronologically across available order_date points."],
                },
                "tool_calls": tool_calls,
            }

    # 3d. Business Problem Diagnosis & Growth Advisor ("problem", "why", "improve", "grow", "increase", "kaise", "badhaye", "issue")
    if any(w in q for w in ("problem", "why", "improve", "grow", "increase", "kaise", "badhaye", "kyu", "kyun", "suggest", "advice", "recommend")):
        gr = kpis.get("gross_revenue", {})
        nr = kpis.get("net_revenue", {})
        gp = kpis.get("gross_profit", {})
        disc = kpis.get("discounts", {})
        ref = kpis.get("refunds", {})
        gross_v = gr.get("value") or 0.0
        ded_v = (disc.get("value") or 0.0) + (ref.get("value") or 0.0)
        ded_pct = (ded_v / gross_v * 100) if gross_v > 0 else 0.0
        best_cat = dash["by_category"][0] if dash["by_category"] else None
        worst_cat = dash["by_category"][-1] if len(dash["by_category"]) > 1 else None
        best_reg = dash["by_region"][0] if dash["by_region"] else None
        worst_reg = dash["by_region"][-1] if len(dash["by_region"]) > 1 else None

        findings = []
        if is_hi:
            findings.append(f"• **Revenue & Margin:** Gross Revenue **${gross_v:,.2f}**, Net Revenue **{_fmt_metric_val(nr)}**, Gross Profit **{_fmt_metric_val(gp)}**.")
            findings.append(f"• **Discount & Refund Leakage:** Kul **${ded_v:,.2f}** ({ded_pct:.1f}% of Gross Revenue) discounts aur refunds mein ja raha hai.")
            if best_cat and worst_cat:
                findings.append(f"• **Category Gap:** **{best_cat['dimension']}** sabse strong hai (${best_cat['gross_revenue']:,.2f}), jabki **{worst_cat['dimension']}** sabse peeche hai (${worst_cat['gross_revenue']:,.2f}).")
            if best_reg and worst_reg:
                findings.append(f"• **Region Gap:** **{best_reg['dimension']}** top par hai (${best_reg['gross_revenue']:,.2f}), aur **{worst_reg['dimension']}** mein growth ka scope hai (${worst_reg['gross_revenue']:,.2f}).")
            actions = (
                "\n\n**Actionable Next Steps:**\n"
                "1. **Investigations** mein jakar weak region/category ka variance check karein.\n"
                "2. **Simulations** mein +5% price ya -10% discount scenario test karein.\n"
                "3. **Recommendations** mein action plan submit karke approve karein."
            )
            content = f"**Business Diagnosis & Growth Analysis ({dash['dataset_name']})**\n" + "\n".join(findings) + actions
        else:
            findings.append(f"• **Revenue & Margin:** Gross Revenue **${gross_v:,.2f}**, Net Revenue **{_fmt_metric_val(nr)}**, Gross Profit **{_fmt_metric_val(gp)}**.")
            findings.append(f"• **Discount & Refund Leakage:** **${ded_v:,.2f}** ({ded_pct:.1f}% of Gross Revenue) is deducted via discounts and refunds.")
            if best_cat and worst_cat:
                findings.append(f"• **Category Spread:** **{best_cat['dimension']}** leads (${best_cat['gross_revenue']:,.2f}), while **{worst_cat['dimension']}** trails (${worst_cat['gross_revenue']:,.2f}).")
            if best_reg and worst_reg:
                findings.append(f"• **Regional Spread:** **{best_reg['dimension']}** leads (${best_reg['gross_revenue']:,.2f}), with expansion room in **{worst_reg['dimension']}** (${worst_reg['gross_revenue']:,.2f}).")
            actions = (
                "\n\n**Recommended Next Steps:**\n"
                "1. Run a period-over-period variance check in **Investigations**.\n"
                "2. Model a discount reduction or pricing test in **Simulations**.\n"
                "3. Track an owner-assigned action in **Recommendations**."
            )
            content = f"**Business Diagnosis & Growth Analysis ({dash['dataset_name']})**\n" + "\n".join(findings) + actions

        return {
            "content": content,
            "evidence": {
                "dataset_name": dash["dataset_name"],
                "table_rows": dash["by_category"],
                "chart_data": dash["by_category"],
                "suggested_followups": (
                    ["Customer repeat rate kya hai?", "Discounts aur refunds ka breakdown dikhao", "Jan vs Feb compare karo"]
                    if is_hi
                    else ["What is our customer repeat rate?", "Break down discounts and refunds", "Compare Jan vs Feb performance"]
                ),
                "assumptions_limitations": ["Diagnostic highlights observational gaps in the mapped dataset; validate causality before executing changes."],
            },
            "tool_calls": tool_calls,
        }

    # 3e. Customer Repeat & Retention Analysis
    if any(w in q for w in ("repeat", "retention", "loyalty", "customer", "customers", "grahak")):
        rows = loaded["rows"]
        if "customer_id" in loaded["confirmed_fields"] and rows:
            cust_orders: dict[str, set[str]] = {}
            cust_rev: dict[str, float] = {}
            for r in rows:
                cid = str(r.get("customer_id") or "")
                oid = str(r.get("order_id") or "")
                if not cid:
                    continue
                cust_orders.setdefault(cid, set()).add(oid or str(len(cust_orders)))
                cust_rev[cid] = cust_rev.get(cid, 0.0) + float(r.get("gross_revenue") or 0.0)
            total_c = len(cust_orders)
            repeat_c = sum(1 for oids in cust_orders.values() if len(oids) >= 2)
            repeat_rate = (repeat_c / total_c * 100) if total_c > 0 else 0.0
            top_customers = sorted(
                [{"customer_id": k, "orders": len(cust_orders[k]), "gross_revenue": round(v, 2)} for k, v in cust_rev.items()],
                key=lambda x: x["gross_revenue"],
                reverse=True,
            )[:5]
            content = (
                f"**Customer & Retention Analysis ({dash['dataset_name']})**\n"
                f"• **Kul Active Customers:** {total_c}\n"
                f"• **Repeat Customers (2+ orders):** {repeat_c} (**Repeat Rate:** {repeat_rate:.1f}%)\n"
                f"• **Top Customer:** `{top_customers[0]['customer_id']}` (${top_customers[0]['gross_revenue']:,.2f}, {top_customers[0]['orders']} orders)"
                if is_hi
                else f"**Customer & Retention Analysis ({dash['dataset_name']})**\n"
                f"• **Active Customers:** {total_c}\n"
                f"• **Repeat Customers (2+ orders):** {repeat_c} (**Repeat Rate:** {repeat_rate:.1f}%)\n"
                f"• **Top Customer:** `{top_customers[0]['customer_id']}` (${top_customers[0]['gross_revenue']:,.2f} across {top_customers[0]['orders']} orders)"
            )
            return {
                "content": content,
                "evidence": {
                    "dataset_name": dash["dataset_name"],
                    "table_rows": top_customers,
                    "suggested_followups": ["Give me a full executive summary", "Is the business profitable?"],
                    "assumptions_limitations": ["Repeat rate is computed across the currently ingested date window."],
                },
                "tool_calls": tool_calls,
            }

    # 4. Full Executive Summary ("summary", "overview", "poora", "sab kuch", "all")
    if any(w in q for w in ("summary", "overview", "poora", "sab kuch", "sabhi", "all kpi", "report", "batao sab")):
        lines = [f"**Executive Summary — {dash['dataset_name']}** ({dash['record_count']:,} records)"]
        for key in ("gross_revenue", "net_revenue", "orders", "units_sold", "aov", "gross_profit", "gross_margin_pct", "active_customers"):
            if key in kpis:
                m = kpis[key]
                lines.append(f"• **{m['name']}:** {_fmt_metric_val(m)}")
        if dash["by_category"]:
            top_c = dash["by_category"][0]
            lines.append(f"\n**Top Category:** {top_c['dimension']} (${top_c['gross_revenue']:,.2f} across {top_c['orders']} orders)")
        if dash["by_region"]:
            top_r = dash["by_region"][0]
            lines.append(f"**Top Region:** {top_r['dimension']} (${top_r['gross_revenue']:,.2f} across {top_r['orders']} orders)")
        return {
            "content": "\n".join(lines),
            "evidence": {
                "dataset_name": dash["dataset_name"],
                "data_freshness_at": dash["data_freshness_at"].isoformat() if dash["data_freshness_at"] else None,
                "chart_data": dash["by_category"],
                "table_rows": dash["by_category"],
                "assumptions_limitations": ["Computed from confirmed canonical mappings in this workspace."],
            },
            "tool_calls": tool_calls,
        }

    # 5. Category / Region / Channel / Product breakdowns
    if any(w in q for w in ("category", "categories", "contributed", "breakdown", "kis category")):
        if not dash["by_category"]:
            return {
                "content": "Category breakdown is unavailable because `category` is not mapped in the active dataset.",
                "evidence": {"assumptions_limitations": ["Missing canonical mapping: category"]},
                "tool_calls": tool_calls,
            }
        sql_res = execute_sandboxed_readonly_sql(
            "SELECT category, SUM(gross_revenue) AS gross_revenue, COUNT(DISTINCT order_id) AS orders "
            "FROM workspace_analytics GROUP BY category ORDER BY gross_revenue DESC",
            loaded["rows"],
        )
        tool_calls.append({"tool": "run_validated_readonly_sql", "status": "ok"})
        top = dash["by_category"][0]
        total_gross = sum((c["gross_revenue"] or 0.0) for c in dash["by_category"])
        share = (top["gross_revenue"] / total_gross * 100) if total_gross > 0 else 0
        breakdown_lines = [
            f"• **{c['dimension']}:** ${c['gross_revenue']:,.2f} ({c['orders']} orders)"
            for c in dash["by_category"]
        ]
        intro = (
            f"**{dash['dataset_name']}** mein sabse zyada revenue **{top['dimension']}** category se aaya hai — **${top['gross_revenue']:,.2f}** ({share:.1f}% share, {top['orders']} orders)."
            if is_hi
            else f"The top contributing category in **{dash['dataset_name']}** is **{top['dimension']}** with **${top['gross_revenue']:,.2f}** ({share:.1f}% of gross revenue across {top['orders']} orders)."
        )
        return {
            "content": f"{intro}\n\n**Category Breakdown:**\n" + "\n".join(breakdown_lines),
            "evidence": {
                "dataset_name": dash["dataset_name"],
                "data_freshness_at": dash["data_freshness_at"].isoformat() if dash["data_freshness_at"] else None,
                "sql_executed": sql_res["sql"],
                "table_rows": sql_res["rows"],
                "chart_data": dash["by_category"],
                "assumptions_limitations": ["Computed from confirmed canonical mappings using read-only SQL."],
            },
            "tool_calls": tool_calls,
        }

    if any(w in q for w in ("region", "ilaka", "zone", "area", "east", "west", "north", "south")):
        if dash["by_region"]:
            sql_res = execute_sandboxed_readonly_sql(
                "SELECT region, SUM(gross_revenue) AS gross_revenue, COUNT(DISTINCT order_id) AS orders "
                "FROM workspace_analytics GROUP BY region ORDER BY gross_revenue DESC",
                loaded["rows"],
            )
            tool_calls.append({"tool": "run_validated_readonly_sql", "status": "ok"})
            top_r = dash["by_region"][0]
            lines = [f"• **{r['dimension']}:** ${r['gross_revenue']:,.2f} ({r['orders']} orders)" for r in dash["by_region"]]
            return {
                "content": f"**Region Performance ({dash['dataset_name']})**\nTop region: **{top_r['dimension']}** (**${top_r['gross_revenue']:,.2f}**)\n\n" + "\n".join(lines),
                "evidence": {
                    "dataset_name": dash["dataset_name"],
                    "sql_executed": sql_res["sql"],
                    "table_rows": sql_res["rows"],
                    "chart_data": dash["by_region"],
                    "assumptions_limitations": ["Computed using validated read-only SQL."],
                },
                "tool_calls": tool_calls,
            }

    if any(w in q for w in ("channel", "web", "store", "mobile")):
        if dash["by_channel"]:
            top_ch = dash["by_channel"][0]
            lines = [f"• **{c['dimension']}:** ${c['gross_revenue']:,.2f} ({c['orders']} orders)" for c in dash["by_channel"]]
            return {
                "content": f"**Channel Performance ({dash['dataset_name']})**\nTop channel: **{top_ch['dimension']}** (**${top_ch['gross_revenue']:,.2f}**)\n\n" + "\n".join(lines),
                "evidence": {
                    "dataset_name": dash["dataset_name"],
                    "table_rows": dash["by_channel"],
                    "chart_data": dash["by_channel"],
                    "assumptions_limitations": ["Grouped by canonical channel field."],
                },
                "tool_calls": tool_calls,
            }

    if any(w in q for w in ("product", "sku", "top product", "best selling")):
        if dash["top_products"]:
            top_p = dash["top_products"][0]
            lines = [f"• **{p['dimension']}:** ${p['gross_revenue']:,.2f} ({p['orders']} orders)" for p in dash["top_products"][:5]]
            return {
                "content": f"**Top Products ({dash['dataset_name']})**\nBest performer: **{top_p['dimension']}** (**${top_p['gross_revenue']:,.2f}**)\n\n" + "\n".join(lines),
                "evidence": {
                    "dataset_name": dash["dataset_name"],
                    "table_rows": dash["top_products"],
                    "chart_data": dash["top_products"],
                    "assumptions_limitations": ["Ranked by gross_revenue descending."],
                },
                "tool_calls": tool_calls,
            }

    # 6. Fuzzy & Multilingual Metric Lookup
    matched_key = _fuzzy_match_metric(q)
    if matched_key and matched_key in kpis:
        m = kpis[matched_key]
        if m["status"] == "unavailable":
            return {
                "content": f"**{m['name']}** is currently **unavailable** for **{dash['dataset_name']}**. Missing dependencies: {', '.join(m['missing_dependencies'])}.",
                "evidence": {
                    "dataset_name": dash["dataset_name"],
                    "metric_formula": m["formula"],
                    "assumptions_limitations": ["NEXORA AI never fabricates unavailable metrics."],
                },
                "tool_calls": tool_calls,
            }
        val_str = _fmt_metric_val(m)
        context_parts = []
        if matched_key == "orders" and kpis.get("aov", {}).get("status") == "available":
            context_parts.append(f"Average Order Value (AOV): **{_fmt_metric_val(kpis['aov'])}**")
        if matched_key == "units_sold" and kpis.get("orders", {}).get("status") == "available":
            context_parts.append(f"Total Orders: **{_fmt_metric_val(kpis['orders'])}**")
        if matched_key in {"gross_revenue", "net_revenue"} and kpis.get("gross_profit", {}).get("status") == "available":
            context_parts.append(f"Gross Profit: **{_fmt_metric_val(kpis['gross_profit'])}**")
        if dash["by_category"]:
            context_parts.append(f"Top Category: **{dash['by_category'][0]['dimension']}**")

        header_line = (
            f"**{dash['dataset_name']}** ke liye **{m['name']}** hai **{val_str}** ({dash['record_count']} records se calculate kiya gaya)."
            if is_hi
            else f"**{m['name']}** for **{dash['dataset_name']}** is **{val_str}** (computed across {dash['record_count']} records)."
        )
        extra = ("\n\n**Related Context:**\n• " + "\n• ".join(context_parts)) if context_parts else ""
        return {
            "content": f"{header_line}{extra}",
            "evidence": {
                "dataset_name": dash["dataset_name"],
                "data_freshness_at": dash["data_freshness_at"].isoformat() if dash["data_freshness_at"] else None,
                "metric_formula": m["formula"],
                "assumptions_limitations": [m["description"]],
            },
            "tool_calls": tool_calls,
        }

    # 7. Ambiguous / fallback clarification
    available_names = [m.name for m in metrics]
    return {
        "content": (
            f"Main aapke dataset (**{dash['dataset_name']}**) ke baare mein in topics par jawab de sakta hoon: "
            f"{', '.join(available_names[:6])}, Category/Region/Product breakdown, Data Quality, ya ML models. "
            "Kripya clarify karein ki aap kaunsa metric dekhna chahte hain?"
            if is_hi
            else f"I can answer questions about your mapped dataset (**{dash['dataset_name']}**) using governed metrics "
            f"({', '.join(available_names[:6])}), category/region/product breakdowns, data quality, or ML models. "
            "Could you clarify which metric or breakdown you'd like to inspect?"
        ),
        "evidence": {
            "dataset_name": dash["dataset_name"],
            "assumptions_limitations": ["Question was ambiguous; requested clarification instead of guessing."],
        },
        "tool_calls": tool_calls,
    }
