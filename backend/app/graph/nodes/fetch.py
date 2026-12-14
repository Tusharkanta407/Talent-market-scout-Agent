"""fetch_postings (LLM tool calling over 3 job sources) and assess_coverage."""

from __future__ import annotations

from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from typing import Any

from langchain_core.messages import AIMessage, HumanMessage, SystemMessage, ToolMessage

from ... import llm
from ...analysis.demand import title_relevant
from ...config import get_settings
from ...schemas.job import JobPosting
from ...sources.dedupe import dedupe
from ...sources.registry import DISPLAY
from ...tools.jobs_tools import JOB_TOOLS
from ..activity import activity
from ..prompts import FETCH_SYSTEM
from ..state import RESET, TalentScoutState
from .common import log, plan_of

TOOLS_BY_NAME = {t.name: t for t in JOB_TOOLS}


def _query_key(name: str, args: dict[str, Any]) -> str:
    if name == "search_competitor_jobs":
        return f"competitor:{args.get('company', '').strip().lower()}|{args.get('location', '').lower()}"
    return f"{args.get('query', '').lower()}|{args.get('location', '').lower()}|{args.get('max_days_old', 30)}"


def _run_tool(name: str, args: dict[str, Any], call_id: str, sources: list[str]) -> ToolMessage:
    tool = TOOLS_BY_NAME[name]
    return tool.invoke({"name": name, "args": args, "id": call_id, "type": "tool_call"},
                       config={"configurable": {"sources": sources}})


def fetch_postings(state: TalentScoutState) -> dict:
    s = get_settings()
    plan = plan_of(state)
    attempt = state.get("fetch_attempts", 0) + 1
    already = set(state.get("queries_run") or [])
    budget = s.max_tool_calls_per_fetch + len(plan.competitors if attempt == 1 else [])
    artifacts: list[dict[str, Any]] = []
    new_queries: list[str] = []
    events: list[dict] = []

    def record(tm: ToolMessage, name: str, args: dict[str, Any]) -> None:
        art = tm.artifact or {}
        artifacts.append(art)
        new_queries.append(_query_key(name, args))
        per = ", ".join(f"{DISPLAY.get(k, k)} {v}" for k, v in (art.get("per_source") or {}).items())
        label = (f"{args.get('company')} '{args.get('role')}'" if name == "search_competitor_jobs"
                 else f"'{args.get('query')}'")
        events.append(activity("fetch_postings", f"{name}({label}, {args.get('location')}): "
                               f"{len(art.get('postings') or [])} postings", tool="JobSearch",
                               detail=per + ("; issues: " + "; ".join(art.get("errors")) if art.get("errors") else ""),
                               data={"per_source": art.get("per_source"), "calls": art.get("calls"),
                                     "cache_hits": art.get("cache_hits")}))

    mode = "llm"
    try:
        model = llm.with_tools(JOB_TOOLS)
        plan_text = (
            f"Approved plan (attempt {attempt}):\n- role: {state.get('role')}\n- title variants: {plan.title_variants}\n"
            f"- location: {plan.location}\n- country_code: {plan.country_code}\n- max_days_old: {plan.max_days_old}\n"
            f"- competitors: {plan.competitors if attempt == 1 else '[] (already searched)'}\n"
            f"- exclude title keywords: {plan.exclude_keywords}\n"
            f"Queries already run (do not repeat): {sorted(already) or 'none'}\nTool call budget: {budget}"
        )
        messages: list = [SystemMessage(FETCH_SYSTEM), HumanMessage(plan_text)]
        calls_made = 0
        for _round in range(2):
            ai: AIMessage = model.invoke(messages)
            messages.append(ai)
            if not ai.tool_calls:
                break
            # Validate calls first, then execute the accepted ones in parallel.
            accepted, replies = [], {}
            keys_this_round: set[str] = set()
            for tc in ai.tool_calls:
                if tc["name"] not in TOOLS_BY_NAME:
                    replies[tc["id"]] = ToolMessage(content="Unknown tool", tool_call_id=tc["id"])
                    continue
                key = _query_key(tc["name"], tc["args"])
                if calls_made + len(accepted) >= budget or key in already or key in new_queries or key in keys_this_round:
                    replies[tc["id"]] = ToolMessage(content="Skipped: budget reached or duplicate query.",
                                                    tool_call_id=tc["id"])
                    continue
                keys_this_round.add(key)
                accepted.append(tc)
            with ThreadPoolExecutor(max_workers=max(1, len(accepted))) as pool:
                results = list(pool.map(lambda tc: _run_tool(tc["name"], tc["args"], tc["id"], plan.sources), accepted))
            for tc, tm in zip(accepted, results):
                replies[tc["id"]] = tm
                record(tm, tc["name"], tc["args"])
            calls_made += len(accepted)
            messages.extend(replies[tc["id"]] for tc in ai.tool_calls)
        if calls_made == 0 and not already:
            raise RuntimeError("model made no tool calls")
    except Exception as exc:
        log.warning("tool-calling fetch failed (%s); running plan queries directly", exc)
        mode = "fallback"
        events.append(activity("fetch_postings", "Model tool calling unavailable; running plan queries directly",
                               tool="LangGraph", status="info", detail=str(exc)[:200]))
        for i, title in enumerate(plan.title_variants):
            args = {"query": title, "location": plan.location, "country_code": plan.country_code,
                    "max_days_old": plan.max_days_old}
            if _query_key("search_jobs", args) in already | set(new_queries):
                continue
            record(_run_tool("search_jobs", args, f"fb{attempt}-{i}", plan.sources), "search_jobs", args)
        if attempt == 1:
            for j, comp in enumerate(plan.competitors[:3]):
                args = {"company": comp, "role": state.get("role", plan.title_variants[0]), "location": plan.location,
                        "country_code": plan.country_code, "max_days_old": 60}
                record(_run_tool("search_competitor_jobs", args, f"fbc{attempt}-{j}", plan.sources),
                       "search_competitor_jobs", args)

    raw = [JobPosting(**p) for p in (state.get("postings") or [])]
    source_counts: Counter[str] = Counter(state.get("source_counts") or {})
    errors: list[str] = []
    for art in artifacts:
        raw.extend(JobPosting(**p) for p in art.get("postings") or [])
        source_counts.update(art.get("per_source") or {})
        for e in art.get("errors") or []:
            if e not in errors and e not in (state.get("fetch_errors") or []):
                errors.append(e)
    unique, removed = dedupe(raw)
    relevant = sum(1 for p in unique if title_relevant(p.title, plan.title_variants, plan.exclude_keywords))
    events.append(activity("fetch_postings", f"Deduplicated to {len(unique)} unique postings ({removed} duplicates "
                           f"removed); {relevant} match the role titles", tool="Deduplicator",
                           data={"unique": len(unique), "removed": removed, "relevant": relevant, "mode": mode}))
    return {
        "postings": [p.model_dump() for p in unique],
        "fetch_attempts": attempt,
        "duplicates_removed": state.get("duplicates_removed", 0) + removed,
        "source_counts": dict(source_counts),
        "relevant_estimate": relevant,
        "queries_run": new_queries,
        "fetch_errors": errors,
        "activity": events,
    }


def assess_coverage(state: TalentScoutState) -> dict:
    s = get_settings()
    plan = plan_of(state)
    found = state.get("relevant_estimate", 0)
    enough = found >= plan.min_postings
    retries_used = state.get("fetch_attempts", 1) - 1
    if enough:
        msg = f"Coverage OK: {found} relevant postings (need {plan.min_postings})"
    elif retries_used < s.max_fetch_retries:
        msg = f"Too few relevant postings: {found} < {plan.min_postings}; will broaden (retry {retries_used + 1} of {s.max_fetch_retries})"
    else:
        msg = f"Only {found} relevant postings after {retries_used} retries; continuing with what we have"
    return {
        "enough_postings": enough,
        # Clear batch results so a refinement pass starts clean before fan-out.
        "batch_results": [RESET],
        "activity": [activity("assess_coverage", msg, tool="LangGraph")],
    }
