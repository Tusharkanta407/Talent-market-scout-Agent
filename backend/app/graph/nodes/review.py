"""review_brief (HITL 3, interrupt) and persist_run (history + long-term memory)."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from langgraph.types import interrupt

from ...memory import store as mem
from ...render.markdown import render_markdown
from ...schemas.brief import MarketBrief
from ..activity import activity
from ..state import TalentScoutState
from .common import request_of, store_or_none


def _apply_corrections(brief: MarketBrief, c: dict[str, Any]) -> tuple[MarketBrief, list[str]]:
    notes: list[str] = []
    b = brief.model_copy(deep=True)
    if c.get("summary"):
        b.summary = c["summary"]
        notes.append("Summary rewritten by CSM")
    r = b.recommendations
    if c.get("suggested_title"):
        notes.append(f"Title: {r.suggested_title} -> {c['suggested_title']}")
        r.suggested_title = c["suggested_title"]
    if c.get("salary_band"):
        notes.append(f"Salary band: {r.salary_band} -> {c['salary_band']}")
        r.salary_band = c["salary_band"]
    if c.get("top_skills"):
        skills = c["top_skills"] if isinstance(c["top_skills"], list) else [s.strip() for s in str(c["top_skills"]).split(",")]
        notes.append(f"Lead skills: {', '.join(r.top_skills)} -> {', '.join(skills)}")
        r.top_skills = skills
    if c.get("notes"):
        r.notes = list(c["notes"]) if isinstance(c["notes"], list) else [str(c["notes"])]
        notes.append("Recommendation notes edited")
    if c.get("add_note"):
        r.notes.append(str(c["add_note"]))
        notes.append(f"Note added: {c['add_note']}")
    if c.get("outlook") in ("Favourable", "Competitive", "Hard to fill"):
        notes.append(f"Outlook: {b.hiring_outlook.outlook} -> {c['outlook']}")
        b.hiring_outlook.outlook = c["outlook"]
        b.hiring_outlook.reason = c.get("outlook_reason") or f"Set by CSM ({c['outlook']})."
    for fid, text in (c.get("insights") or {}).items():
        for ins in b.insights:
            if ins.fact_id == fid and text:
                ins.text = text
                notes.append(f"Insight {fid} reworded")
    remove = set(c.get("remove_insights") or [])
    if remove:
        b.insights = [i for i in b.insights if i.fact_id not in remove]
        notes.append(f"Removed insights: {', '.join(sorted(remove))}")
    b.corrections = [*b.corrections, *notes]
    return b, notes


def review_brief(state: TalentScoutState) -> dict:
    brief = MarketBrief(**state["brief"])
    if not request_of(state).require_review:
        return {"review_action": "auto",
                "activity": [activity("review_brief", "Review skipped (disabled); brief saved as draft",
                                      tool="LangGraph")]}
    decision = interrupt({"type": "brief_review", "brief": brief.model_dump(), "markdown": state.get("brief_markdown")})
    if isinstance(decision, str):
        decision = {"action": decision}
    action = (decision or {}).get("action", "approve")
    if action == "refine":
        instruction = str(decision.get("instruction") or "").strip()
        if instruction:
            return {"review_action": "refine", "refine_instruction": instruction, "status": "running",
                    "activity": [activity("review_brief", "CSM requested more research", tool="LangGraph",
                                          detail=instruction)]}
        action = "approve"
    notes: list[str] = []
    if action == "edit":
        brief, notes = _apply_corrections(brief, decision.get("corrections") or {})
    approve = action == "approve" or bool(decision.get("approve", True))
    if approve:
        brief.approved = True
        brief.approved_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
    msg = ("CSM approved the brief" if approve else "CSM edited the brief") + (f" ({len(notes)} corrections)" if notes else "")
    return {
        "brief": brief.model_dump(),
        "brief_markdown": render_markdown(brief),
        "review_action": action,
        "status": "running",
        "activity": [activity("review_brief", msg, tool="LangGraph", detail="; ".join(notes) or None)],
    }


def persist_run(state: TalentScoutState) -> dict:
    store = store_or_none()
    brief = MarketBrief(**state["brief"])
    cid = state.get("client_id")
    if store is not None:
        mem.save_history(store, cid, state["run_id"], {
            "run_id": state["run_id"], "thread_id": state.get("thread_id"), "role": brief.role,
            "location": brief.location, "client_name": brief.client_name, "outlook": brief.hiring_outlook.outlook,
            "postings_analysed": brief.run_notes.postings_analysed, "approved": brief.approved,
            "median_salary": brief.compensation.get("median"), "currency": brief.currency,
            "summary": brief.summary, "brief": brief.model_dump(), "markdown": state.get("brief_markdown"),
        })
        mem.learn_from_run(store, cid, currency=brief.currency, location=brief.location,
                           competitors=state.get("competitors") or [], role=brief.role)
        for c in brief.corrections:
            mem.add_correction(store, cid, c, state["run_id"])
    return {
        "status": "completed",
        "activity": [activity("persist_run", "Saved to research history and client memory", tool="LangGraph")],
    }
