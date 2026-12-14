"""generate_brief: LLM phrases computed facts into a Pydantic MarketBrief; numbers come from facts only."""

from __future__ import annotations

from datetime import datetime, timezone

from ... import llm
from ...analysis.salary import format_amount
from ...schemas.analysis import Fact, MergedAnalysis
from ...schemas.brief import (
    QA, BriefDraft, HiringOutlook, Insight, MarketBrief, Recommendations, RunNotes,
)
from ...render.markdown import render_markdown
from ...sources.registry import DISPLAY
from ..activity import activity
from ..prompts import BRIEF_SYSTEM
from ..state import TalentScoutState
from .common import log, memory_text, plan_of, request_of

REQUIRED_DIMENSIONS = ("demand", "compensation", "skills")


def _fallback_draft(a: MergedAnalysis, role: str, location: str, outlook: str, reason: str) -> BriefDraft:
    n = a.analysed_count
    comp = a.compensation
    pay = (f"advertised pay centres on {format_amount(comp['median'], comp['currency'])} a year"
           if comp.get("median") is not None and comp.get("disclosed", 0) >= 3 else "few postings disclose pay")
    top_sk = ", ".join(s.skill for s in a.skills[:3]) or "no consistent skills"
    titles = a.top_titles
    return BriefDraft(
        summary=f"We found {n} relevant {role} postings in {location}. {pay.capitalize()}, and the most requested "
                f"skills are {top_sk}.",
        insights=[{"fact_id": f.fact_id, "text": f.statement} for f in a.facts if f.dimension != "coverage"][:8],
        suggested_title=titles[0]["title"] if titles else role,
        recommendation_notes=[],
        hiring_outlook=outlook,  # type: ignore[arg-type]
        outlook_reason=reason,
    )


def generate_brief(state: TalentScoutState) -> dict:
    a = MergedAnalysis(**state["analysis"])
    plan = plan_of(state)
    req = request_of(state)
    role, location = state["role"], plan.location
    currency = a.compensation.get("currency") or state.get("currency") or "USD"
    facts = {f.fact_id: f for f in a.facts}
    signal = a.outlook_signal or {"label": "Competitive", "reasons": []}
    heuristic_reason = "; ".join(signal.get("reasons", [])) or "limited demand signals"

    facts_text = "\n".join(f"- {f.fact_id} [{f.dimension}, {f.confidence}]: {f.statement}" for f in a.facts)
    prompt = (
        f"Client: {state.get('client_name') or 'n/a'}\nRole: {role}\nLocation: {location}\nCurrency: {currency}\n"
        f"Client budget (annual max): {req.target_budget_max or 'n/a'}\n"
        f"Client experience range (years): {state.get('experience_min', 'n/a')}-{state.get('experience_max', 'n/a')}; "
        f"seniority: {state.get('seniority') or 'any'}\n"
        f"Observed top titles: {[t['title'] + ' (' + str(t['count']) + ')' for t in a.top_titles[:6]]}\n"
        f"Computed outlook signal: {signal.get('label')} ({heuristic_reason})\n"
        f"Warnings: {a.warnings or 'none'}\n\nFACTS:\n{facts_text}\n\nMemory / CSM preferences:\n{memory_text(state)}"
    )
    models = llm.models_in_use()
    try:
        draft: BriefDraft = llm.structured(BriefDraft, temperature=0.2).invoke([("system", BRIEF_SYSTEM), ("human", prompt)])
    except Exception as exc:
        log.warning("brief LLM failed: %s", exc)
        draft = _fallback_draft(a, role, location, signal["label"], heuristic_reason)
        models = ["deterministic-template"]

    # Attach numbers from facts; drop insights that reference unknown facts.
    insights: list[Insight] = []
    used: set[str] = set()
    for d in draft.insights:
        f = facts.get(d.fact_id)
        if not f or f.fact_id in used:
            continue
        used.add(f.fact_id)
        insights.append(Insight(fact_id=f.fact_id, dimension=f.dimension, text=d.text.strip() or f.statement,
                                confidence=f.confidence, evidence_count=f.evidence_count, base_count=f.base_count,
                                posting_ids=f.posting_ids, confidence_reason=f.confidence_reason))
    for dim in REQUIRED_DIMENSIONS:
        if not any(i.dimension == dim for i in insights):
            f: Fact | None = next((x for x in a.facts if x.dimension == dim and x.fact_id not in used), None)
            if f:
                used.add(f.fact_id)
                insights.append(Insight(fact_id=f.fact_id, dimension=f.dimension, text=f.statement,
                                        confidence=f.confidence, evidence_count=f.evidence_count,
                                        base_count=f.base_count, posting_ids=f.posting_ids,
                                        confidence_reason=f.confidence_reason))

    comp = a.compensation
    band_conf = facts["comp_disclosure"].confidence if "comp_disclosure" in facts else "Low"
    if comp.get("disclosed", 0) >= 3 and comp.get("p25") is not None:
        band = f"{format_amount(comp['p25'], currency)} - {format_amount(comp['p75'], currency)} per year"
        band_min, band_max = comp["p25"], comp["p75"]
    else:
        band = f"Insufficient data: only {comp.get('disclosed', 0)} of {a.analysed_count} postings disclose pay"
        band_min = band_max = None
    top_skills = [s.skill for s in a.skills if s.category != "Soft"][:5]
    observed = {t["title"].lower() for t in a.top_titles}
    title = draft.suggested_title.strip() or (a.top_titles[0]["title"] if a.top_titles else role)
    title_rationale = draft.title_rationale
    if observed and title.lower() not in observed and a.top_titles:
        title_rationale = (title_rationale + " " if title_rationale else "") + \
            f"(most common observed title: {a.top_titles[0]['title']})"

    outlook_label = signal["label"]
    reason = draft.outlook_reason if draft.hiring_outlook == outlook_label and draft.outlook_reason else \
        f"{outlook_label}: {heuristic_reason}."

    qa = [QA(**x) for x in state.get("clarification_qa") or []]
    notes = RunNotes(
        questions_asked=qa,
        plan_edits=list(state.get("plan_edits") or []),
        postings_fetched=a.total_fetched + state.get("duplicates_removed", 0),
        postings_analysed=a.analysed_count,
        postings_excluded=a.excluded_irrelevant,
        duplicates_removed=state.get("duplicates_removed", 0),
        sources_used={DISPLAY.get(k, k): v for k, v in (state.get("source_counts") or {}).items()},
        source_errors=list(state.get("fetch_errors") or []),
        fetch_attempts=state.get("fetch_attempts", 0),
        broaden_steps=list(state.get("broaden_history") or []),
        assumptions=list(dict.fromkeys(state.get("assumptions") or [])),
        warnings=a.warnings + (
            [f"Search retries exhausted with only {a.analysed_count} relevant postings."]
            if not state.get("enough_postings") else []),
        models_used=models,
        batches=len(state.get("batch_results") or []),
        extraction_methods=a.extraction_methods,
    )
    brief = MarketBrief(
        run_id=state["run_id"], client_name=state.get("client_name"), role=role, location=location,
        currency=currency, generated_at=datetime.now(timezone.utc).isoformat(timespec="seconds"),
        summary=draft.summary.strip(), insights=insights,
        recommendations=Recommendations(
            suggested_title=title, title_rationale=title_rationale, salary_band=band, salary_band_min=band_min,
            salary_band_max=band_max, currency=currency, salary_band_confidence=band_conf, top_skills=top_skills,
            notes=draft.recommendation_notes[:4],
        ),
        hiring_outlook=HiringOutlook(outlook=outlook_label, reason=reason, signal=signal),
        demand=a.demand, compensation=comp, skills=a.skills, competitors=a.competitors, run_notes=notes,
    )
    return {
        "brief": brief.model_dump(),
        "brief_markdown": render_markdown(brief),
        "activity": [activity("generate_brief", f"Brief ready: {outlook_label}, {len(insights)} insights",
                              tool="BriefWriter")],
    }
