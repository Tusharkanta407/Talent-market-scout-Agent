"""analyse_batch (parallel worker, one per Send) and merge_analysis (fan-in)."""

from __future__ import annotations

from ... import llm
from ...analysis.aggregate import AnalysisContext, build_analysis
from ...analysis.demand import title_relevant
from ...analysis.skills import keyword_skills
from ...schemas.analysis import BatchExtraction, BatchResult, PostingExtraction
from ...schemas.job import JobPosting
from ...sources.normalize import COUNTRY_CURRENCY
from ..activity import activity
from ..prompts import EXTRACT_SYSTEM
from ..state import BatchState, TalentScoutState
from .common import log, plan_of, request_of

DESC_CHARS = 900


def _keyword_extraction(p: JobPosting, variants: list[str]) -> PostingExtraction:
    return PostingExtraction(posting_id=p.job_id, is_relevant=title_relevant(p.title, variants),
                             skills=keyword_skills(f"{p.title} {p.description}"))


def analyse_batch(state: BatchState) -> dict:
    postings = [JobPosting(**p) for p in state["postings"]]
    ids = [p.job_id for p in postings]
    idx, total = state["batch_index"], state["batch_total"]
    listing = "\n\n".join(
        f"[{p.job_id}] {p.title} | {p.company} | {p.location}\n{p.description[:DESC_CHARS]}" for p in postings
    )
    variants = state.get("title_variants") or [state["role"]]
    prompt = (f"Requested role: {state['role']}\nAccepted title variants: {', '.join(variants)}\n"
              f"Requested seniority: {state.get('seniority') or 'any'}; experience: {state.get('experience') or 'any'}\n"
              f"Location: {state['location']}\nCSM notes: {state.get('requirements_text') or 'n/a'}\n\n"
              f"Return exactly {len(postings)} items, one per posting id.\n\nPostings:\n\n{listing}")
    method, error = "llm", None
    try:
        out: BatchExtraction = llm.structured(BatchExtraction).invoke([("system", EXTRACT_SYSTEM), ("human", prompt)])
        by_id = {e.posting_id: e for e in out.items if e.posting_id in ids}
        missing = [p for p in postings if p.job_id not in by_id]
        for p in missing:
            by_id[p.job_id] = _keyword_extraction(p, variants)
        extractions = [by_id[i] for i in ids]
        if missing:
            error = f"{len(missing)} postings missing from LLM output; keyword fallback used for them"
    except Exception as exc:
        log.warning("batch %s extraction failed: %s", idx, exc)
        method, error = "keyword_fallback", str(exc)[:200]
        extractions = [_keyword_extraction(p, variants) for p in postings]
    result = BatchResult(batch_index=idx, posting_ids=ids, extractions=extractions, method=method, error=error)
    relevant = sum(1 for e in extractions if e.is_relevant)
    return {
        "batch_results": [result.model_dump()],
        "activity": [activity("analyse_batch", f"Batch {idx + 1}/{total} analysed: {relevant}/{len(ids)} relevant "
                              f"({'LLM' if method == 'llm' else 'keyword fallback'})", tool="MarketAnalyzer",
                              status="completed" if method == "llm" else "info", detail=error)],
    }


def merge_analysis(state: TalentScoutState) -> dict:
    plan = plan_of(state)
    req = request_of(state)
    postings = [JobPosting(**p) for p in state.get("postings") or []]
    batches = [BatchResult(**b) for b in state.get("batch_results") or []]
    currency = state.get("currency") or COUNTRY_CURRENCY.get(plan.country_code, "USD")
    ctx = AnalysisContext(
        target_currency=currency,
        default_currency=COUNTRY_CURRENCY.get(plan.country_code, currency),
        title_variants=list(dict.fromkeys([v for v in [state.get("role"), *plan.title_variants] if v])),
        exclude_keywords=plan.exclude_keywords,
        competitors=plan.competitors,
        experience_min=state.get("experience_min"),
        experience_max=state.get("experience_max"),
        budget_max=req.target_budget_max,
    )
    analysis = build_analysis(postings, batches, ctx)
    comp = analysis.compensation
    return {
        "analysis": analysis.model_dump(),
        "postings": [p.model_dump() for p in postings],
        "activity": [activity(
            "merge_analysis",
            f"Merged {len(batches)} batch(es): {analysis.analysed_count} relevant postings, "
            f"{comp.get('disclosed', 0)} with pay, {len(analysis.skills)} skills ranked",
            tool="MarketAnalyzer", detail="; ".join(analysis.warnings) or None,
        )],
    }
