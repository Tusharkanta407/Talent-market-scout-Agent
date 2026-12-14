"""Typed graph state. One TalentScoutState per research run (= one checkpointer thread)."""

from __future__ import annotations

from typing import Annotated, Any, Optional, TypedDict

RESET = "__reset__"


def append_or_reset(left: Optional[list], right: Optional[list]) -> list:
    """Append reducer that can also clear: a list starting with RESET replaces the history."""
    left = left or []
    if not right:
        return left
    if right and right[0] == RESET:
        return list(right[1:])
    return left + list(right)


class TalentScoutState(TypedDict, total=False):
    # ---- identity ----
    run_id: str                      # unique id for this research run
    thread_id: str                   # checkpointer thread (resume key)
    status: str                      # running | awaiting_input | completed | cancelled | failed

    # ---- intake ----
    request: dict[str, Any]          # HiringRequest as submitted by the CSM
    client_id: Optional[str]
    client_name: Optional[str]
    role: str                        # normalized, searchable role
    location: str                    # normalized location
    country_code: str                # ISO alpha-2, lowercase (drives Adzuna country + SerpAPI gl)
    currency: str                    # currency all pay is normalized into
    seniority: Optional[str]
    experience_min: Optional[float]
    experience_max: Optional[float]
    competitors: list[str]
    memory_context: dict[str, Any]   # prefs, workspace instructions, past corrections loaded from Store
    preferences_applied: list[str]   # which fields came from long-term memory

    # ---- HITL 1: clarification ----
    clarity: dict[str, Any]          # last ClarityAssessment
    clarify_rounds: int              # how many times we paused to ask
    clarification_qa: Annotated[list[dict[str, str]], append_or_reset]
    assumptions: Annotated[list[str], append_or_reset]

    # ---- HITL 2: search plan ----
    plan: dict[str, Any]             # SearchPlan
    plan_approved: bool
    plan_edits: Annotated[list[str], append_or_reset]

    # ---- collection ----
    postings: list[dict[str, Any]]   # deduped JobPosting dicts (overwritten by fetch node)
    fetch_attempts: int              # fetch cycles in the current research pass
    duplicates_removed: int
    source_counts: dict[str, int]    # raw postings returned per source
    relevant_estimate: int           # title-matched postings (used by the coverage decision)
    enough_postings: bool
    queries_run: Annotated[list[str], append_or_reset]
    fetch_errors: Annotated[list[str], append_or_reset]
    broaden_history: Annotated[list[str], append_or_reset]

    # ---- analysis (Send fan-out / fan-in) ----
    batch_results: Annotated[list[dict[str, Any]], append_or_reset]
    analysis: dict[str, Any]         # MergedAnalysis

    # ---- brief + HITL 3 ----
    brief: dict[str, Any]            # MarketBrief
    brief_markdown: str
    review_action: str               # approve | edit | refine | auto
    refinements: Annotated[list[str], append_or_reset]
    refine_instruction: str

    # ---- observability ----
    activity: Annotated[list[dict[str, Any]], append_or_reset]
    error: Optional[str]


class BatchState(TypedDict):
    """Payload for one parallel analyse_batch worker (sent with Send)."""

    batch_index: int
    batch_total: int
    postings: list[dict[str, Any]]
    role: str
    title_variants: list[str]
    location: str
    seniority: Optional[str]
    experience: str
    requirements_text: str
