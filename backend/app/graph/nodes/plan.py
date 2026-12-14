"""draft_plan, approve_plan (HITL 2), broaden_plan, prepare_refine."""

from __future__ import annotations

import re
from typing import Any, Optional

from langgraph.types import interrupt
from pydantic import BaseModel, Field

from ... import llm
from ...config import get_settings
from ...schemas.plan import SearchPlan, SearchPlanDraft
from ...sources.registry import DISPLAY
from ..activity import activity
from ..prompts import BROADEN_SYSTEM, PLAN_SYSTEM, REFINE_SYSTEM
from ..state import RESET, TalentScoutState
from .common import log, memory_text, plan_of, qa_text, request_of

EDITABLE = {"title_variants", "location", "country_code", "max_days_old", "target_postings", "min_postings",
            "competitors", "exclude_keywords", "sources"}


def _enabled_sources() -> list[str]:
    return [k for k, ok in get_settings().sources_configured.items() if ok]


def draft_plan(state: TalentScoutState) -> dict:
    s = get_settings()
    req = request_of(state)
    role, location = state["role"], state["location"]
    prompt = (
        f"Role: {role}\nLocation: {location} (country {state.get('country_code')})\n"
        f"Seniority: {state.get('seniority') or 'n/a'}; experience {state.get('experience_min')}-{state.get('experience_max')} yrs\n"
        f"Priority skills: {', '.join(req.priority_skills) or 'n/a'}\nNotes: {req.requirements_text or 'n/a'}\n"
        f"Clarifications:\n{qa_text(state)}\n\nMemory:\n{memory_text(state)}"
    )
    try:
        d: SearchPlanDraft = llm.structured(SearchPlanDraft).invoke([("system", PLAN_SYSTEM), ("human", prompt)])
        variants = [v.strip() for v in d.title_variants if v.strip()]
        rationale, max_days, exclude = d.rationale, d.max_days_old, d.exclude_keywords
    except Exception as exc:
        log.warning("plan LLM failed: %s", exc)
        variants, rationale, max_days, exclude = [role], "Fallback plan (LLM unavailable): search the role as given.", 30, []
    if role.lower() not in {v.lower() for v in variants}:
        variants.insert(0, role)
    plan = SearchPlan(
        title_variants=variants[:4],
        location=location,
        country_code=state.get("country_code") or "in",
        max_days_old=max(7, min(int(max_days or 30), 90)),
        target_postings=s.target_postings,
        min_postings=s.min_postings,
        competitors=state.get("competitors") or [],
        exclude_keywords=[e for e in exclude if e and e.lower() not in role.lower()][:6],
        sources=_enabled_sources(),
        rationale=rationale,
    )
    return {
        "plan": plan.model_dump(),
        "plan_approved": False,
        "fetch_attempts": 0,
        "activity": [activity("draft_plan", f"Drafted search plan: {len(plan.title_variants)} titles x "
                              f"{len(plan.sources)} sources, last {plan.max_days_old} days", tool="LangGraph",
                              detail=", ".join(plan.title_variants))],
    }


def plan_payload(plan: SearchPlan) -> dict[str, Any]:
    return {
        "type": "plan_approval",
        "plan": plan.model_dump(),
        "queries": {DISPLAY.get(src, src): plan.queries_for(src) for src in plan.sources},
        "editable_fields": sorted(EDITABLE),
    }


def _apply_edits(plan: SearchPlan, edits: dict[str, Any]) -> tuple[SearchPlan, list[str]]:
    data = plan.model_dump()
    notes = []
    for key, value in (edits or {}).items():
        if key not in EDITABLE or value in (None, "", []):
            continue
        if key in {"title_variants", "competitors", "exclude_keywords", "sources"} and isinstance(value, str):
            value = [v.strip() for v in value.split(",") if v.strip()]
        if key == "sources":
            value = [v for v in value if v in DISPLAY]
        if data.get(key) != value:
            notes.append(f"{key}: {data.get(key)} -> {value}")
            data[key] = value
    return SearchPlan(**data), notes


def approve_plan(state: TalentScoutState) -> dict:
    plan = plan_of(state)
    if not request_of(state).require_plan_approval:
        return {"plan_approved": True, "activity": [activity("approve_plan", "Plan auto-approved (approval disabled)",
                                                               tool="LangGraph")]}
    decision = interrupt(plan_payload(plan))
    if isinstance(decision, str):
        decision = {"action": decision}
    action = (decision or {}).get("action", "approve")
    if action == "cancel":
        return {"plan_approved": False, "status": "cancelled",
                "activity": [activity("approve_plan", "CSM cancelled the research", tool="LangGraph", status="failed")]}
    notes: list[str] = []
    if action == "edit" or decision.get("plan"):
        plan, notes = _apply_edits(plan, decision.get("plan") or {})
    msg = "CSM approved the search plan" + (f" with {len(notes)} edit(s)" if notes else "")
    return {
        "plan": plan.model_dump(),
        "plan_approved": True,
        "plan_edits": notes,
        "status": "running",
        "activity": [activity("approve_plan", msg, tool="LangGraph", detail="; ".join(notes) or None)],
    }


class BroadenSuggestion(BaseModel):
    new_title_variants: list[str] = Field(default_factory=list, description="Full replacement list, 2-5 titles")
    broader_location: Optional[str] = Field(None, description="Wider location, only for level 2")
    reason: str


def _strip_seniority(title: str) -> str:
    return re.sub(r"\b(senior|sr\.?|junior|jr\.?|lead|principal|staff|i{1,3}|[123])\b", "", title, flags=re.I).strip(" -")


def broaden_plan(state: TalentScoutState) -> dict:
    plan = plan_of(state)
    level = plan.broaden_level + 1
    found = state.get("relevant_estimate", 0)
    prompt = (f"Level: {level}\nRole: {state['role']}\nCurrent titles: {plan.title_variants}\n"
              f"Current location: {plan.location} (country {plan.country_code})\n"
              f"Relevant postings found: {found}, need {plan.min_postings}")
    try:
        sug: BroadenSuggestion = llm.structured(BroadenSuggestion).invoke([("system", BROADEN_SYSTEM), ("human", prompt)])
    except Exception as exc:
        log.warning("broaden LLM failed: %s", exc)
        sug = BroadenSuggestion(reason="fallback broadening (LLM unavailable)")

    titles = list(plan.title_variants)
    for t in sug.new_title_variants or [_strip_seniority(t) for t in plan.title_variants]:
        if t and t.lower() not in {x.lower() for x in titles}:
            titles.append(t)
    location = plan.location
    if level >= 2:
        if sug.broader_location:
            location = sug.broader_location
        elif "," in plan.location:
            location = plan.location.split(",")[-1].strip()
    new_plan = plan.model_copy(update={
        "title_variants": titles[:6],
        "location": location,
        "max_days_old": min(90, max(plan.max_days_old, 60 if level == 1 else 90)),
        "exclude_keywords": plan.exclude_keywords if level == 1 else [],
        "broaden_level": level,
    })
    step = (f"Level {level}: only {found} relevant postings (< {plan.min_postings}); "
            f"titles {plan.title_variants} -> {new_plan.title_variants}"
            + (f"; location {plan.location} -> {location}" if location != plan.location else "")
            + f"; window {plan.max_days_old} -> {new_plan.max_days_old} days. {sug.reason}")
    return {
        "plan": new_plan.model_dump(),
        "broaden_history": [step],
        "activity": [activity("broaden_plan", f"Broadening search (retry {level}): too few postings ({found})",
                              tool="LangGraph", detail=step)],
    }


class RefineChange(BaseModel):
    title_variants: Optional[list[str]] = None
    location: Optional[str] = None
    country_code: Optional[str] = None
    competitors_add: list[str] = Field(default_factory=list)
    exclude_keywords_add: list[str] = Field(default_factory=list)
    max_days_old: Optional[int] = None
    summary: str = Field(..., description="One line describing the change")


def prepare_refine(state: TalentScoutState) -> dict:
    plan = plan_of(state)
    instruction = state.get("refine_instruction", "")
    try:
        ch: RefineChange = llm.structured(RefineChange).invoke([
            ("system", REFINE_SYSTEM),
            ("human", f"Current plan: {plan.model_dump_json()}\nInstruction: {instruction}"),
        ])
    except Exception as exc:
        log.warning("refine LLM failed: %s", exc)
        m = re.search(r"(?i:compare|vs\.?|versus|against)\s+(?i:with\s+|to\s+)?([A-Z][\w&.\- ]{1,40})", instruction)
        ch = RefineChange(competitors_add=[m.group(1).strip()] if m else [], summary=f"Fallback refine: {instruction}")
    update: dict[str, Any] = {"broaden_level": 0}
    if ch.title_variants:
        update["title_variants"] = ch.title_variants[:4]
    if ch.location:
        update["location"] = ch.location
    if ch.country_code:
        update["country_code"] = ch.country_code.lower()[:2]
    if ch.max_days_old:
        update["max_days_old"] = max(7, min(ch.max_days_old, 90))
    update["competitors"] = list(dict.fromkeys([*plan.competitors, *ch.competitors_add]))
    update["exclude_keywords"] = list(dict.fromkeys([*plan.exclude_keywords, *ch.exclude_keywords_add]))
    new_plan = plan.model_copy(update=update)
    return {
        "plan": new_plan.model_dump(),
        "plan_approved": False,
        "competitors": new_plan.competitors,
        "location": new_plan.location,
        "country_code": new_plan.country_code,
        "refinements": [instruction],
        "postings": [],
        "fetch_attempts": 0,
        "duplicates_removed": 0,
        "source_counts": {},
        "queries_run": [RESET],
        "fetch_errors": [RESET],
        "broaden_history": [RESET],
        "plan_edits": [RESET, f"Refinement: {ch.summary}"],
        "activity": [activity("prepare_refine", f"Refinement requested: {ch.summary}", tool="LangGraph",
                              detail=instruction)],
    }
