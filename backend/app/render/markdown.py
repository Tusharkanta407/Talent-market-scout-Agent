"""MarketBrief (JSON) -> client-readable Markdown. Template-based so it never drifts from the JSON."""

from __future__ import annotations

from ..analysis.salary import format_amount
from ..schemas.brief import MarketBrief


def render_markdown(b: MarketBrief) -> str:
    ccy = b.currency
    comp = b.compensation or {}
    demand = b.demand or {}
    n = b.run_notes.postings_analysed
    lines: list[str] = []
    title = f"# Talent Market Brief: {b.role}, {b.location}"
    lines += [title, ""]
    meta = [f"Generated {b.generated_at[:10]}"]
    if b.client_name:
        meta.insert(0, f"Prepared for {b.client_name}")
    meta.append(f"{n} postings analysed")
    meta.append("Approved by CSM" if b.approved else "Draft (pending CSM review)")
    lines += [" | ".join(meta), ""]

    lines += ["## Summary", "", b.summary, ""]

    o = b.hiring_outlook
    lines += ["## Hiring outlook", "", f"**{o.outlook}**: {o.reason}", ""]

    lines += ["## Key numbers", ""]
    lines.append(f"- Relevant postings: {demand.get('relevant_postings', n)} from {demand.get('unique_employers', 'n/a')} employers")
    if comp.get("median") is not None:
        lines.append(
            f"- Median advertised pay: {format_amount(comp['median'], ccy)} per year "
            f"(middle 50%: {format_amount(comp.get('p25'), ccy)}-{format_amount(comp.get('p75'), ccy)})"
        )
    lines.append(f"- Pay disclosed in {comp.get('disclosed', 0)} of {n} postings ({round((comp.get('disclosure_rate') or 0) * 100)}%)")
    rec = demand.get("recency") or {}
    if rec:
        lines.append(f"- Posted in last 7 days: {rec.get('last_7_days', 0)}; last 30 days: {rec.get('last_30_days', 0)}")
    lines.append("")

    lines += ["## Insights", "", "| Confidence | Insight | Evidence |", "| --- | --- | --- |"]
    for i in b.insights:
        lines.append(f"| {i.confidence} | {i.text} | {i.evidence_count} of {i.base_count} postings |")
    lines.append("")

    if b.skills:
        lines += ["## Most requested skills", "", "| Skill | Postings | Share |", "| --- | --- | --- |"]
        for s in b.skills[:10]:
            lines.append(f"| {s.skill} | {s.count} | {round(s.share * 100)}% |")
        lines.append("")

    top = demand.get("top_employers") or []
    if top:
        lines += ["## Top hiring employers", ""]
        for t in top[:8]:
            lines.append(f"- {t['company']}: {t['postings']} postings")
        lines.append("")

    if b.competitors:
        lines += ["## Competitor view", "", "| Employer | Postings | Median pay | Top skills |", "| --- | --- | --- | --- |"]
        for c in b.competitors:
            if not c.postings:
                lines.append(f"| {c.company} | none found | - | no matching postings in the searched sources |")
                continue
            pay = format_amount(c.median_salary, ccy) if c.median_salary else "insufficient data"
            lines.append(f"| {c.company} | {c.postings} | {pay} | {', '.join(c.top_skills[:4]) or '-'} |")
        lines.append("")

    r = b.recommendations
    lines += ["## Recommendations", ""]
    lines.append(f"- **Job title:** {r.suggested_title}" + (f" ({r.title_rationale})" if r.title_rationale else ""))
    lines.append(f"- **Salary band:** {r.salary_band} (confidence: {r.salary_band_confidence})")
    lines.append(f"- **Lead the JD with:** {', '.join(r.top_skills) or 'n/a'}")
    for note in r.notes:
        lines.append(f"- {note}")
    lines.append("")

    rn = b.run_notes
    lines += ["## Run notes", ""]
    if rn.questions_asked:
        lines.append("**Clarifying questions**")
        for qa in rn.questions_asked:
            lines.append(f"- Q: {qa.question}  \n  A: {qa.answer}")
        lines.append("")
    lines.append(f"- Postings fetched: {rn.postings_fetched}; duplicates removed: {rn.duplicates_removed}; "
                 f"analysed: {rn.postings_analysed}; excluded as off-role: {rn.postings_excluded}")
    if rn.sources_used:
        lines.append("- Sources: " + ", ".join(f"{k} ({v})" for k, v in rn.sources_used.items()))
    lines.append(f"- Fetch attempts: {rn.fetch_attempts}")
    for s in rn.broaden_steps:
        lines.append(f"- Broadened search: {s}")
    for e in rn.source_errors:
        lines.append(f"- Source issue: {e}")
    for e in rn.plan_edits:
        lines.append(f"- Plan edit by CSM: {e}")
    for a in rn.assumptions:
        lines.append(f"- Assumption: {a}")
    for w in rn.warnings:
        lines.append(f"- Warning: {w}")
    for c in b.corrections:
        lines.append(f"- CSM correction: {c}")
    if rn.models_used:
        lines.append(f"- Models: {', '.join(rn.models_used)}; analysis batches: {rn.batches}")
    lines.append("")
    lines.append("_Hiring outlook is a demand-side proxy: job postings measure employer demand, not candidate supply._")
    return "\n".join(lines)
