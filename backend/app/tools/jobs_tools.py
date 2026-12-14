"""Jobs APIs exposed as LangChain tools. The model decides which queries to run.

Each tool returns (short summary for the model, full payload as artifact). The artifact never
goes back into the prompt, which keeps the context small while the graph keeps every posting.
"""

from __future__ import annotations

from typing import Any

from langchain_core.runnables import RunnableConfig
from langchain_core.tools import tool

from ..sources.dedupe import norm_company
from ..sources.registry import DISPLAY, MultiSourceResult, search_all


def _sources_from(config: RunnableConfig | None) -> list[str] | None:
    return ((config or {}).get("configurable") or {}).get("sources")


def _summary(label: str, res: MultiSourceResult, postings_count: int) -> str:
    per = ", ".join(f"{DISPLAY.get(k, k)}={v}" for k, v in res.per_source.items())
    with_pay = sum(1 for p in res.postings if p.has_salary)
    msg = f"{label}: {postings_count} postings ({per}); {with_pay} disclose pay."
    if res.errors:
        msg += " Source issues: " + "; ".join(res.errors)
    sample = sorted({p.title for p in res.postings})[:8]
    if sample:
        msg += " Sample titles: " + " | ".join(sample)
    return msg


def _artifact(res: MultiSourceResult, postings: list, query: str) -> dict[str, Any]:
    return {
        "query": query,
        "postings": [p.model_dump() for p in postings],
        "per_source": res.per_source,
        "calls": res.calls,
        "cache_hits": res.cache_hits,
        "errors": res.errors,
        "error_kinds": res.error_kinds,
    }


@tool(response_format="content_and_artifact")
def search_jobs(
    query: str,
    location: str,
    country_code: str,
    max_days_old: int = 30,
    config: RunnableConfig = None,  # type: ignore[assignment]
) -> tuple[str, dict[str, Any]]:
    """Search real job postings across Adzuna, JSearch and Google Jobs (SerpAPI) at once.

    Args:
        query: One job title to search, e.g. "Data Analyst". Use one title variant per call.
        location: City or region, e.g. "Bangalore" or "Austin, Texas".
        country_code: ISO 3166 alpha-2 lowercase country code, e.g. "in", "us", "gb".
        max_days_old: Only include postings newer than this many days.
    """
    res = search_all(query, location, country_code, max_days_old, _sources_from(config))
    return _summary(f"'{query}' in {location}", res, len(res.postings)), _artifact(res, res.postings, query)


@tool(response_format="content_and_artifact")
def search_competitor_jobs(
    company: str,
    role: str,
    location: str,
    country_code: str,
    max_days_old: int = 60,
    config: RunnableConfig = None,  # type: ignore[assignment]
) -> tuple[str, dict[str, Any]]:
    """Find postings for a role at one specific competitor employer.

    Args:
        company: Employer name, e.g. "Uber".
        role: Job title, e.g. "Backend Engineer".
        location: City or region.
        country_code: ISO 3166 alpha-2 lowercase country code.
        max_days_old: Only include postings newer than this many days.
    """
    query = f"{role} {company}"
    res = search_all(query, location, country_code, max_days_old, _sources_from(config))
    target = norm_company(company)
    matched = [
        p for p in res.postings
        if target and (target in norm_company(p.company) or norm_company(p.company) in target) and p.company
    ]
    return (
        _summary(f"{company} '{role}' in {location}", res, len(matched)) + f" Matched employer: {len(matched)}.",
        _artifact(res, matched, query),
    )


JOB_TOOLS = [search_jobs, search_competitor_jobs]
