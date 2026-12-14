"""Graph state -> frontend DTOs (camelCase, shapes in talentscout/src/types/research.ts)."""

from __future__ import annotations

import math
import re
from collections import Counter
from typing import Any, Optional

from ..analysis.demand import days_old
from ..analysis.salary import format_amount, normalize_posting_salary
from ..analysis.skills import keyword_skills
from ..schemas.intake import HiringRequest
from ..schemas.job import JobPosting
from ..sources.normalize import COUNTRY_CURRENCY
from ..sources.registry import DISPLAY

WORK_MODE_OUT = {"onsite": "Onsite", "hybrid": "Hybrid", "remote": "Remote"}
TOOL_OUT = {"JobSearch": "JobSearch", "Deduplicator": "Deduplicator", "MarketAnalyzer": "MarketAnalyzer",
            "BriefWriter": "BriefWriter"}


def _camel(key: str) -> str:
    head, *rest = key.split("_")
    return head + "".join(w[:1].upper() + w[1:] for w in rest)


def camelize(obj: Any) -> Any:
    if isinstance(obj, dict):
        return {_camel(k) if isinstance(k, str) else k: camelize(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [camelize(v) for v in obj]
    return obj


def money_units(amount: Optional[float], currency: str) -> float:
    """INR -> lakhs (LPA); other currencies -> thousands. Matches the UI's formatCompensation()."""
    if amount is None or (isinstance(amount, float) and math.isnan(amount)):
        return 0.0
    return round(amount / (100_000 if currency == "INR" else 1_000), 1)


def _range_label(lo: float, hi: float, ccy: str) -> str:
    if ccy == "INR":
        return f"₹{lo / 100_000:.1f}–{hi / 100_000:.1f} LPA"
    sym = {"USD": "$", "GBP": "£", "EUR": "€", "SGD": "S$"}.get(ccy, ccy + " ")
    return f"{sym}{lo / 1000:.0f}k–{hi / 1000:.0f}k"


# ---------------- requests ----------------

def _parse_experience(band: str) -> tuple[Optional[float], Optional[float]]:
    nums = [float(n) for n in re.findall(r"\d+(?:\.\d+)?", band or "")]
    if not nums:
        return None, None
    if "+" in band:
        return nums[0], None
    return (nums[0], nums[1]) if len(nums) >= 2 else (nums[0], nums[0])


def request_from_ui(body: dict[str, Any], client: Optional[dict[str, Any]], settings: dict[str, Any]) -> HiringRequest:
    """Accepts either {clientId, requirements:{...UI form...}} or a raw HiringRequest-shaped body."""
    if "role" in body:
        return HiringRequest(**body)
    r = body.get("requirements") or {}
    ccy = (r.get("currency") or (client or {}).get("preferredCurrency") or "").upper() or None
    unit = 100_000 if ccy == "INR" else 1_000
    lo, hi = _parse_experience(r.get("experienceBand", ""))
    notes = [r.get("csmNotes") or ""]
    if r.get("urgency"):
        notes.append(f"Urgency: {r['urgency']}")
    return HiringRequest(
        role=r.get("roleTitle", "").strip() or body.get("rawRequest", "").strip() or "Unspecified role",
        location=r.get("location", ""),
        client_id=body.get("clientId"),
        client_name=(client or {}).get("name"),
        experience_min=lo, experience_max=hi,
        work_mode=(r.get("workMode") or "").lower() or None,
        currency=ccy,
        requirements_text=" ".join(n for n in notes if n).strip(),
        priority_skills=r.get("prioritySkills") or [],
        competitors=r.get("competitors") or [],
        target_budget_min=(r["targetBudgetMin"] * unit) if r.get("targetBudgetMin") else None,
        target_budget_max=(r["targetBudgetMax"] * unit) if r.get("targetBudgetMax") else None,
        urgency=r.get("urgency"),
        raw_request=body.get("rawRequest", ""),
        require_plan_approval=body.get("requirePlanApproval", settings.get("requirePlanApproval", True)),
        require_review=body.get("requireReview", True),
        ui=r,
    )


# ---------------- pieces ----------------

def _extractions(values: dict[str, Any]) -> dict[str, dict[str, Any]]:
    return {e["posting_id"]: e for b in values.get("batch_results") or [] for e in b.get("extractions", [])}


def plan_dto(values: dict[str, Any]) -> Optional[dict[str, Any]]:
    plan = values.get("plan")
    if not plan:
        return None
    lo, hi = values.get("experience_min"), values.get("experience_max")
    exp = values.get("seniority") or (f"{lo:g}–{hi:g} yrs" if lo is not None and hi is not None else
                                      f"{lo:g}+ yrs" if lo is not None else "Any experience")

    def q(src: str) -> list[str]:
        if src not in plan.get("sources", []):
            return []
        if src == "adzuna":
            return [f"{t} | where={plan['location']}" for t in plan["title_variants"]]
        return [f"{t} in {plan['location']}" for t in plan["title_variants"]]

    return {
        "approved": bool(values.get("plan_approved")),
        "titleVariants": plan["title_variants"],
        "targetLocations": [plan["location"]],
        "location": plan["location"],
        "countryCode": plan["country_code"],
        "maxDaysOld": plan["max_days_old"],
        "targetPostings": plan["target_postings"],
        "minPostings": plan["min_postings"],
        "estimatedPostings": plan["target_postings"],
        "competitorFocus": plan.get("competitors", []),
        "excludeKeywords": plan.get("exclude_keywords", []),
        "sources": [DISPLAY.get(s, s) for s in plan.get("sources", [])],
        "adzunaQueries": q("adzuna"),
        "jsearchQueries": q("jsearch"),
        "serpapiQueries": q("serpapi"),
        "experienceFilter": exp,
        "deduplicationStrategy": "Same normalized title + company + city (or same apply URL) across sources is counted once",
        "rationale": plan.get("rationale", ""),
        "broadenLevel": plan.get("broaden_level", 0),
    }


def evidence_dto(values: dict[str, Any]) -> list[dict[str, Any]]:
    currency = values.get("currency") or "USD"
    cc = (values.get("plan") or {}).get("country_code", "")
    default_ccy = COUNTRY_CURRENCY.get(cc, currency)
    ex = _extractions(values)
    excluded = set((values.get("analysis") or {}).get("excluded_ids") or [])
    out = []
    for raw in values.get("postings") or []:
        p = JobPosting(**raw)
        e = ex.get(p.job_id) or {}
        pt, _ = normalize_posting_salary(p, currency, default_ccy)
        if pt:
            disp = _range_label(pt.annual_min, pt.annual_max, currency) if pt.annual_min != pt.annual_max \
                else format_amount(pt.annual_min, currency)
        else:
            disp = p.salary_text or "Undisclosed"
        lo, hi = e.get("experience_min"), e.get("experience_max")
        exp = (f"{lo:g}–{hi:g} yrs" if lo is not None and hi is not None and lo != hi else
               f"{lo:g}+ yrs" if lo is not None else "Not stated")
        age = days_old(p.posted_at)
        out.append({
            "id": p.job_id,
            "title": p.title,
            "company": p.company or "Unknown employer",
            "location": p.location,
            "workMode": WORK_MODE_OUT.get(p.work_mode or "", "Unspecified"),
            "source": DISPLAY.get(p.sources[0], p.sources[0]) if p.sources else "Unknown",
            "sources": [DISPLAY.get(s, s) for s in p.sources],
            "publisher": p.publisher,
            "postedDaysAgo": age,
            "postedAt": p.posted_at,
            "salaryMin": money_units(pt.annual_min, currency) if pt else None,
            "salaryMax": money_units(pt.annual_max, currency) if pt else None,
            "salaryDisplay": disp,
            "salaryOrigin": p.salary_origin,
            "currency": currency,
            "experienceYears": exp,
            "skills": e.get("skills") or keyword_skills(f"{p.title} {p.description}")[:8],
            "summary": p.description[:320] + ("…" if len(p.description) > 320 else ""),
            "sourceUrl": p.url,
            "dedupeClusterSize": len(p.sources),
            "relevant": p.job_id not in excluded if values.get("analysis") else None,
        })
    return out


def _sourcing_channel(demand: dict[str, Any]) -> str:
    pubs = {k: v for k, v in (demand.get("publisher_mix") or {}).items() if k != "Adzuna"}
    if pubs:
        top = sorted(pubs.items(), key=lambda kv: -kv[1])[:3]
        return "Most-used job boards in this sample: " + ", ".join(f"{k} ({v})" for k, v in top)
    mix = demand.get("source_mix") or {}
    if mix:
        return "Postings found via " + ", ".join(f"{DISPLAY.get(k, k)} ({v})" for k, v in mix.items())
    return "Not enough publisher data"


def brief_dto(values: dict[str, Any]) -> Optional[dict[str, Any]]:
    b = values.get("brief")
    if not b:
        return None
    ccy = b["currency"]
    comp = b.get("compensation") or {}
    demand = b.get("demand") or {}
    postings = {p["job_id"]: p for p in values.get("postings") or []}

    def fmt(x: Optional[float]) -> str:
        return format_amount(x, ccy) if x is not None else "Insufficient data"

    companies = []
    seen = set()
    for c in b.get("competitors") or []:
        seen.add(c["company"].lower())
        modes = Counter(postings.get(i, {}).get("work_mode") for i in c.get("posting_ids", []))
        mode = next((WORK_MODE_OUT[m] for m, _ in modes.most_common() if m in WORK_MODE_OUT), "Unspecified")
        companies.append({
            "company": c["company"], "activePostings": c["postings"],
            "medianPayNumeric": money_units(c.get("median_salary"), ccy), "medianPayFormatted": fmt(c.get("median_salary")),
            "workMode": mode, "isRequestedCompetitor": True, "found": c.get("found", True),
            "postingIds": c.get("posting_ids", []), "topSkills": c.get("top_skills", []),
        })
    for t in demand.get("top_employers") or []:
        if len(companies) >= 8 or t["company"].lower() in seen:
            continue
        modes = Counter(postings.get(i, {}).get("work_mode") for i in t.get("posting_ids", []))
        mode = next((WORK_MODE_OUT[m] for m, _ in modes.most_common() if m in WORK_MODE_OUT), "Unspecified")
        companies.append({
            "company": t["company"], "activePostings": t["postings"], "medianPayNumeric": 0,
            "medianPayFormatted": "n/a", "workMode": mode, "isRequestedCompetitor": False, "found": True,
            "postingIds": t.get("posting_ids", []), "topSkills": [],
        })

    rec = b["recommendations"]
    return {
        "totalPostings": b["run_notes"]["postings_analysed"],
        "uniqueEmployers": demand.get("unique_employers", 0),
        "medianPayNumeric": money_units(comp.get("median"), ccy),
        "medianPayFormatted": fmt(comp.get("median")),
        "p25PayFormatted": fmt(comp.get("p25")),
        "p75PayFormatted": fmt(comp.get("p75")),
        "salaryDisclosed": comp.get("disclosed", 0),
        "salaryDisclosureRate": comp.get("disclosure_rate", 0),
        "currency": ccy,
        "outlook": b["hiring_outlook"]["outlook"],
        "outlookSummary": b["hiring_outlook"]["reason"],
        "outlookSignal": b["hiring_outlook"].get("signal", {}),
        "executiveSummary": b["summary"],
        "topSkills": [
            {"skill": s["skill"], "percentage": round(s["share"] * 100), "postingCount": s["count"],
             "category": s.get("category", "Core"), "postingIds": s.get("posting_ids", [])}
            for s in (b.get("skills") or [])[:10]
        ],
        "salaryDistribution": [
            {"band": _range_label(h["min"], h["max"], ccy), "count": h["count"],
             "minVal": money_units(h["min"], ccy), "maxVal": money_units(h["max"], ccy)}
            for h in comp.get("histogram") or []
        ],
        "competitorDemand": companies,
        "recommendations": {
            "suggestedTitle": rec["suggested_title"],
            "titleRationale": rec.get("title_rationale", ""),
            "suggestedSalaryRange": rec["salary_band"],
            "salaryBandConfidence": rec.get("salary_band_confidence", "Low"),
            "leadSkills": ", ".join(rec.get("top_skills") or []),
            "sourcingChannel": _sourcing_channel(demand),
            "notes": rec.get("notes") or [],
        },
        "insights": [
            {"factId": i["fact_id"], "dimension": i["dimension"], "text": i["text"], "confidence": i["confidence"],
             "postingCount": i["evidence_count"], "baseCount": i["base_count"], "postingIds": i["posting_ids"],
             "confidenceReason": i.get("confidence_reason", "")}
            for i in b.get("insights") or []
        ],
        "recency": demand.get("recency", {}),
        "sourceMix": {DISPLAY.get(k, k): v for k, v in (demand.get("source_mix") or {}).items()},
        "publisherMix": demand.get("publisher_mix", {}),
        "runNotes": camelize(b.get("run_notes") or {}),
        "corrections": b.get("corrections") or [],
        "approved": b.get("approved", False),
        "approvedAt": b.get("approved_at"),
        "generatedAt": b.get("generated_at"),
    }


def timeline_dto(values: dict[str, Any], interrupt_type: Optional[str], status: str) -> list[dict[str, Any]]:
    steps = []
    for a in values.get("activity") or []:
        steps.append({
            "id": a["id"], "label": a["message"], "detail": a.get("detail"), "node": a.get("node"),
            "tool": TOOL_OUT.get(a.get("tool") or "", "LangGraph"),
            "status": "completed" if a.get("status") in ("completed", "info") else a.get("status", "completed"),
            "timestamp": (a.get("ts") or "")[11:16], "ts": a.get("ts"), "data": a.get("data") or {},
        })
    if status == "awaiting_input" and interrupt_type:
        label = {"clarification": "Waiting for your answers to clarifying questions",
                 "plan_approval": "Waiting for you to approve the search plan",
                 "brief_review": "Waiting for your review of the brief"}.get(interrupt_type, "Waiting for input")
        steps.append({"id": f"wait-{interrupt_type}", "label": label, "tool": "LangGraph", "status": "awaiting_input",
                      "timestamp": "", "node": "interrupt"})
    elif status == "running":
        steps.append({"id": "running", "label": "Agent working…", "tool": "LangGraph", "status": "running",
                      "timestamp": "", "node": "running"})
    return steps


def _requirements_from_request(req: dict[str, Any], values: dict[str, Any]) -> dict[str, Any]:
    """UI-shaped requirements for runs started from a raw HiringRequest (CLI, API clients)."""
    ccy = values.get("currency") or req.get("currency") or "USD"
    lo, hi = req.get("experience_min"), req.get("experience_max")
    band = (f"{lo:g}–{hi:g} yrs" if lo is not None and hi is not None else
            f"{lo:g}+ yrs" if lo is not None else req.get("seniority") or "Any")
    return {
        "roleTitle": values.get("role") or req.get("role", ""),
        "experienceBand": band,
        "location": values.get("location") or req.get("location", ""),
        "workMode": WORK_MODE_OUT.get(req.get("work_mode") or "", "Hybrid"),
        "currency": ccy,
        "targetBudgetMin": money_units(req["target_budget_min"], ccy) if req.get("target_budget_min") else None,
        "targetBudgetMax": money_units(req["target_budget_max"], ccy) if req.get("target_budget_max") else None,
        "prioritySkills": req.get("priority_skills") or [],
        "competitors": values.get("competitors") or req.get("competitors") or [],
        "urgency": req.get("urgency") or "Standard (30-45d)",
        "csmNotes": req.get("requirements_text") or req.get("raw_request") or "",
    }


def session_dto(thread_id: str, values: dict[str, Any], interrupts: list[Any], status: str,
                error: Optional[str], index: dict[str, Any]) -> dict[str, Any]:
    req = values.get("request") or {}
    pending = interrupts[0] if interrupts else None
    ptype = pending.get("type") if pending else None

    clarifications = []
    if ptype == "clarification":
        clarifications = [{"id": q["id"], "question": q["question"], "rationale": q.get("rationale", ""),
                           "options": q.get("options", []), "field": q.get("field", "")}
                          for q in pending.get("questions", [])]
    answered = [{"id": f"a{i}", "question": qa["question"], "rationale": "", "options": [],
                 "selectedAnswer": qa["answer"]} for i, qa in enumerate(values.get("clarification_qa") or [], 1)]

    role = values.get("role") or req.get("role", "")
    return {
        "id": thread_id,
        "threadId": thread_id,
        "runId": values.get("run_id"),
        "clientId": values.get("client_id") or req.get("client_id") or index.get("clientId"),
        "clientName": values.get("client_name"),
        "shortTitle": role if len(role) <= 22 else role[:21] + "…",
        "roleTitle": role,
        "location": values.get("location") or req.get("location", ""),
        "status": status,
        "errorMessage": error,
        "createdAt": index.get("createdAt"),
        "updatedAt": index.get("updatedAt"),
        "requirements": req.get("ui") or _requirements_from_request(req, values),
        "request": req,
        "loaded": True,
        "pendingInterrupt": pending,
        "clarifications": clarifications,
        "answeredClarifications": answered,
        "assumptions": values.get("assumptions") or [],
        "searchPlan": plan_dto(values),
        "brief": brief_dto(values),
        "briefMarkdown": values.get("brief_markdown"),
        "evidence": evidence_dto(values) if values.get("postings") else [],
        "timeline": timeline_dto(values, ptype, status),
        "messages": index.get("messages") or [],
        "fetchErrors": values.get("fetch_errors") or [],
        "broadenHistory": values.get("broaden_history") or [],
    }


def session_index_entry(dto: dict[str, Any]) -> dict[str, Any]:
    """Light record stored in ("sessions",) for workspace lists."""
    brief = dto.get("brief") or {}
    return {
        "id": dto["threadId"], "clientId": dto.get("clientId"), "clientName": dto.get("clientName"),
        "shortTitle": dto.get("shortTitle"), "roleTitle": dto.get("roleTitle"), "location": dto.get("location"),
        "status": dto.get("status"), "errorMessage": dto.get("errorMessage"),
        "requirements": dto.get("requirements") or {},
        "pendingInterruptType": (dto.get("pendingInterrupt") or {}).get("type"),
        "outlook": brief.get("outlook"), "totalPostings": brief.get("totalPostings"),
        "medianPayFormatted": brief.get("medianPayFormatted"), "approved": brief.get("approved", False),
    }
