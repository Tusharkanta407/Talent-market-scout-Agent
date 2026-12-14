"""Conditional edges. These are the agent's routing decisions, made in the graph."""

from __future__ import annotations

from typing import Union

from langgraph.graph import END
from langgraph.types import Send

from ..config import get_settings
from .state import BatchState, TalentScoutState


def route_after_clarity(state: TalentScoutState) -> str:
    """Decision 1: request clear? -> plan, otherwise pause and ask."""
    return "draft_plan" if (state.get("clarity") or {}).get("is_clear") else "clarify"


def route_after_plan_approval(state: TalentScoutState) -> str:
    return END if state.get("status") == "cancelled" else "fetch_postings"


def make_batches(state: TalentScoutState) -> list[Send]:
    s = get_settings()
    postings = state.get("postings") or []
    size = max(5, s.batch_size)
    chunks = [postings[i:i + size] for i in range(0, len(postings), size)]
    req = state.get("request") or {}
    lo, hi = state.get("experience_min"), state.get("experience_max")
    experience = f"{lo if lo is not None else '?'}-{hi if hi is not None else '?'} years" if (lo, hi) != (None, None) else "any"
    variants = (state.get("plan") or {}).get("title_variants") or [state.get("role", "")]
    return [
        Send("analyse_batch", BatchState(
            batch_index=i, batch_total=len(chunks), postings=chunk, role=state.get("role", ""),
            title_variants=variants, location=state.get("location", ""), seniority=state.get("seniority"),
            experience=experience, requirements_text=req.get("requirements_text", ""),
        ))
        for i, chunk in enumerate(chunks)
    ]


def route_after_coverage(state: TalentScoutState) -> Union[str, list[Send]]:
    """Decision 2: enough postings? -> fan out analysis; otherwise broaden (max retries), then continue anyway."""
    s = get_settings()
    retries_used = state.get("fetch_attempts", 1) - 1
    if not state.get("enough_postings") and retries_used < s.max_fetch_retries:
        return "broaden_plan"
    sends = make_batches(state)
    return sends if sends else "merge_analysis"


def route_after_review(state: TalentScoutState) -> str:
    return "prepare_refine" if state.get("review_action") == "refine" else "persist_run"
