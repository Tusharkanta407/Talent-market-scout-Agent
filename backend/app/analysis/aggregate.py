"""Merge batch extractions into one analysis and a list of evidence-backed facts.

All numbers here are computed from postings. The LLM later only phrases these facts.
"""

from __future__ import annotations

import re
from collections import Counter
from dataclasses import dataclass, field
from typing import Iterable, Optional

from ..schemas.analysis import BatchResult, CompetitorStat, Fact, MergedAnalysis, PostingExtraction
from ..schemas.job import JobPosting
from ..sources.dedupe import norm_company
from . import confidence as conf
from .demand import demand_metrics, title_relevant
from .outlook import score as outlook_score
from .salary import format_amount, histogram, normalize_posting_salary, parse_salary_text, percentile
from .skills import count_skills, keyword_skills

SOURCE_NAMES = {"adzuna": "Adzuna", "jsearch": "JSearch", "serpapi": "Google Jobs (SerpApi)"}


@dataclass
class AnalysisContext:
    target_currency: str
    default_currency: str
    title_variants: list[str]
    exclude_keywords: list[str] = field(default_factory=list)
    competitors: list[str] = field(default_factory=list)
    experience_min: Optional[float] = None
    experience_max: Optional[float] = None
    budget_max: Optional[float] = None


def _norm_ws(s: str) -> str:
    return re.sub(r"\s+", " ", s).strip().lower()


def apply_salary_quotes(postings: list[JobPosting], extractions: dict[str, PostingExtraction]) -> int:
    """Accept an LLM salary quote only if it appears verbatim in the posting text."""
    added = 0
    for i, p in enumerate(postings):
        ex = extractions.get(p.job_id)
        if p.has_salary or not ex or not ex.salary_quote:
            continue
        quote = ex.salary_quote.strip()
        if len(quote) < 3 or _norm_ws(quote) not in _norm_ws(p.description):
            continue
        parsed = parse_salary_text(quote)
        if not parsed:
            continue
        lo, hi, ccy, period = parsed
        postings[i] = p.model_copy(update={
            "salary_min": lo, "salary_max": hi, "salary_currency": ccy, "salary_period": period,
            "salary_text": quote, "salary_origin": "description_quote",
        })
        added += 1
    return added


def _pct(x: float) -> str:
    return f"{round(x * 100)}%"


def _norm_title(t: str) -> str:
    return " ".join(re.sub(r"[^a-z0-9+#]+", " ", t.lower()).split())


def build_analysis(postings: list[JobPosting], batches: Iterable[BatchResult], ctx: AnalysisContext) -> MergedAnalysis:
    batch_list = list(batches)
    extractions: dict[str, PostingExtraction] = {}
    methods: Counter[str] = Counter()
    for b in batch_list:
        methods[b.method] += 1
        for ex in b.extractions:
            extractions[ex.posting_id] = ex

    warnings: list[str] = []
    total = len(postings)
    # Mutates the caller's list in place so verified quotes also show up in the evidence table.
    quotes_added = apply_salary_quotes(postings, extractions)

    # Relevance: an exact role-phrase match in the title always counts; otherwise the LLM verdict,
    # falling back to the title heuristic when the LLM gave none.
    role_phrase = _norm_title(ctx.title_variants[0]) if ctx.title_variants else ""
    excludes = [x.lower() for x in ctx.exclude_keywords if x]

    def is_rel(p: JobPosting) -> bool:
        if role_phrase and f" {role_phrase} " in f" {_norm_title(p.title)} " and not any(x in p.title.lower() for x in excludes):
            return True
        ex = extractions.get(p.job_id)
        if ex is not None:
            return ex.is_relevant
        return title_relevant(p.title, ctx.title_variants, ctx.exclude_keywords)

    relevant = [p for p in postings if is_rel(p)]

    # Seniority filter (deterministic, only when the CSM gave an experience range):
    # drop postings whose stated minimum experience is 4+ years above the requested maximum,
    # or internships when the request needs 2+ years.
    seniority_excluded = 0
    if ctx.experience_min is not None or ctx.experience_max is not None:
        ceiling = (ctx.experience_max if ctx.experience_max is not None else ctx.experience_min or 0) + 4
        kept = []
        for p in relevant:
            ex = extractions.get(p.job_id)
            too_senior = ex is not None and ex.experience_min is not None and ex.experience_min >= ceiling
            intern = ex is not None and (ex.seniority or "").lower() == "intern" and (ctx.experience_min or 0) >= 2
            if too_senior or intern:
                seniority_excluded += 1
            else:
                kept.append(p)
        relevant = kept
        if seniority_excluded:
            warnings.append(f"{seniority_excluded} postings excluded for seniority far outside the requested "
                            f"{ctx.experience_min if ctx.experience_min is not None else '?'}-"
                            f"{ctx.experience_max if ctx.experience_max is not None else '?'} years.")

    if total >= 20 and len(relevant) < max(5, int(0.1 * total)):
        heuristic = [p for p in postings if title_relevant(p.title, ctx.title_variants, ctx.exclude_keywords)]
        if len(heuristic) > len(relevant):
            warnings.append(
                f"LLM marked only {len(relevant)} of {total} postings relevant; used title matching instead "
                f"({len(heuristic)} postings)."
            )
            relevant = heuristic
    excluded_ids = [p.job_id for p in postings if p.job_id not in {r.job_id for r in relevant}]
    n = len(relevant)

    # ---- Compensation ----
    points, rejected, notes_counter = [], Counter(), Counter()
    for p in relevant:
        pt, reason = normalize_posting_salary(p, ctx.target_currency, ctx.default_currency)
        if pt:
            points.append(pt)
            notes_counter.update(pt.notes)
        elif reason:
            rejected[reason] += 1
    origin_by_id = {p.job_id: p.salary_origin for p in relevant}
    mids = sorted(pt.midpoint for pt in points)
    d = len(points)
    rate = d / n if n else 0.0
    comp = {
        "currency": ctx.target_currency,
        "period": "year",
        "disclosed": d,
        "disclosure_rate": round(rate, 4),
        "median": round(percentile(mids, 0.5), 2) if d else None,
        "p25": round(percentile(mids, 0.25), 2) if d else None,
        "p75": round(percentile(mids, 0.75), 2) if d else None,
        "min": round(mids[0], 2) if d else None,
        "max": round(mids[-1], 2) if d else None,
        "histogram": histogram(mids, 5) if d >= 5 else [],
        "posting_ids": [pt.posting_id for pt in points],
        "by_origin": dict(Counter(origin_by_id.get(pt.posting_id) or "unknown" for pt in points)),
        "normalization_notes": dict(notes_counter),
        "rejected": dict(rejected),
        "quotes_from_descriptions": quotes_added,
    }
    if d and d < 3:
        warnings.append(f"Only {d} postings disclose pay; salary figures are directional only.")
    if notes_counter:
        warnings.append("Some salaries were normalized: " + ", ".join(f"{k} ({v})" for k, v in notes_counter.items()))

    # ---- Skills ----
    per_posting: dict[str, list[str]] = {}
    for p in relevant:
        ex = extractions.get(p.job_id)
        per_posting[p.job_id] = ex.skills if ex and ex.skills else keyword_skills(f"{p.title} {p.description}")
    skills = count_skills(per_posting, n)

    # ---- Demand ----
    demand = demand_metrics(relevant)

    # ---- Experience ----
    exp_values = [extractions[p.job_id].experience_min for p in relevant
                  if p.job_id in extractions and extractions[p.job_id].experience_min is not None]
    experience = {}
    if exp_values:
        sv = sorted(exp_values)
        experience = {"stated": len(sv), "median_min_years": percentile(sv, 0.5),
                      "entry_level_share": round(sum(1 for v in sv if v <= 1) / len(sv), 3)}

    # ---- Competitors ----
    competitors: list[CompetitorStat] = []
    for comp_name in ctx.competitors:
        key = norm_company(comp_name)
        mine = [p for p in relevant if key and p.company and (key in norm_company(p.company) or norm_company(p.company) in key)]
        cps = [pt for pt in points if pt.posting_id in {p.job_id for p in mine}]
        cmids = sorted(pt.midpoint for pt in cps)
        cskills = count_skills({p.job_id: per_posting.get(p.job_id, []) for p in mine}, len(mine) or 1, top_n=5)
        competitors.append(CompetitorStat(
            company=comp_name, postings=len(mine), posting_ids=[p.job_id for p in mine], salary_disclosed=len(cps),
            median_salary=round(percentile(cmids, 0.5), 2) if len(cmids) >= 3 else None,
            top_skills=[s.skill for s in cskills],
            top_titles=[t for t, _ in Counter(p.title for p in mine).most_common(3)],
            found=bool(mine),
        ))

    # ---- Facts ----
    facts: list[Fact] = []
    all_ids = [p.job_id for p in relevant]
    c, why = conf.volume(n)
    facts.append(Fact(
        fact_id="demand_volume", dimension="demand",
        statement=f"{n} relevant postings from {demand['unique_employers']} distinct employers "
                  f"({total} fetched, {total - n} excluded as not matching the role).",
        evidence_count=n, base_count=n, posting_ids=all_ids, confidence=c, confidence_reason=why,
        data={"relevant": n, "fetched": total, "unique_employers": demand["unique_employers"]},
    ))
    rec = demand["recency"]
    dated = n - rec["unknown_date"]
    if dated:
        c, why = conf.volume(dated)
        facts.append(Fact(
            fact_id="demand_recency", dimension="demand",
            statement=f"{rec['last_7_days']} of {dated} dated postings were posted in the last 7 days and "
                      f"{rec['last_30_days']} in the last 30 days.",
            evidence_count=dated, base_count=n,
            posting_ids=[p.job_id for p in relevant if p.posted_at], confidence=c, confidence_reason=why,
            data=rec,
        ))
    top = demand["top_employers"][:5]
    if top:
        ev = sum(t["postings"] for t in top)
        c, why = conf.count_based(ev)
        facts.append(Fact(
            fact_id="demand_top_employers", dimension="demand",
            statement="Top hiring employers: " + ", ".join(f"{t['company']} ({t['postings']})" for t in top) + ".",
            evidence_count=ev, base_count=n,
            posting_ids=[i for t in top for i in t["posting_ids"]], confidence=c, confidence_reason=why,
            data={"top_employers": [{k: t[k] for k in ("company", "postings")} for t in top]},
        ))
    c, why = conf.salary(d, rate)
    if d >= 3:
        facts.append(Fact(
            fact_id="comp_range", dimension="compensation",
            statement=f"Median advertised pay is {format_amount(comp['median'], ctx.target_currency)} per year; "
                      f"middle 50% {format_amount(comp['p25'], ctx.target_currency)}-"
                      f"{format_amount(comp['p75'], ctx.target_currency)} (from {d} postings that disclose pay).",
            evidence_count=d, base_count=n, posting_ids=comp["posting_ids"], confidence=c, confidence_reason=why,
            data={k: comp[k] for k in ("median", "p25", "p75", "currency", "period")},
        ))
    facts.append(Fact(
        fact_id="comp_disclosure", dimension="compensation",
        statement=f"{d} of {n} postings ({_pct(rate)}) disclose pay.",
        evidence_count=d, base_count=n, posting_ids=comp["posting_ids"], confidence=c, confidence_reason=why,
        data={"disclosed": d, "rate": round(rate, 4)},
    ))
    for s in [s for s in skills if s.category != "Soft"][:6]:
        c, why = conf.skill(n, s.share)
        facts.append(Fact(
            fact_id=f"skill_{re.sub(r'[^a-z0-9]+', '_', s.skill.lower()).strip('_')}", dimension="skills",
            statement=f"{s.skill} is requested in {s.count} of {n} postings ({_pct(s.share)}).",
            evidence_count=s.count, base_count=n, posting_ids=s.posting_ids, confidence=c, confidence_reason=why,
            data={"skill": s.skill, "count": s.count, "share": s.share},
        ))
    for cs in competitors:
        c, why = conf.count_based(cs.postings, high=8, medium=3)
        pay = (f"; median pay {format_amount(cs.median_salary, ctx.target_currency)} from {cs.salary_disclosed} disclosed"
               if cs.median_salary else "; not enough disclosed pay to benchmark")
        facts.append(Fact(
            fact_id=f"competitor_{re.sub(r'[^a-z0-9]+', '_', cs.company.lower()).strip('_')}", dimension="competitors",
            statement=(f"{cs.company} has {cs.postings} matching postings{pay}." if cs.found
                       else f"No matching {cs.company} postings were found in this sample."),
            evidence_count=cs.postings, base_count=n, posting_ids=cs.posting_ids,
            confidence=c if cs.found else "Low", confidence_reason=why,
            data=cs.model_dump(exclude={"posting_ids"}),
        ))
    if experience:
        c, why = conf.count_based(experience["stated"], high=30, medium=10)
        facts.append(Fact(
            fact_id="demand_experience", dimension="demand",
            statement=f"Of {experience['stated']} postings stating experience, the median minimum is "
                      f"{experience['median_min_years']:.0f} years; {_pct(experience['entry_level_share'])} accept 0-1 years.",
            evidence_count=experience["stated"], base_count=n,
            posting_ids=[p.job_id for p in relevant if p.job_id in extractions and extractions[p.job_id].experience_min is not None],
            confidence=c, confidence_reason=why, data=experience,
        ))
    mix = demand["source_mix"]
    facts.append(Fact(
        fact_id="coverage_sources", dimension="coverage",
        statement="Postings by source: " + ", ".join(f"{SOURCE_NAMES.get(k, k)} {v}" for k, v in mix.items())
                  + f"; {demand['multi_source_confirmed']} confirmed on 2+ sources.",
        evidence_count=n, base_count=n, posting_ids=all_ids, confidence=conf.volume(n)[0],
        confidence_reason="source coverage", data={"source_mix": mix},
    ))

    signal = outlook_score(
        n, demand["unique_employers"], demand["fresh_share_14d"], ctx.experience_min, ctx.budget_max, comp["median"]
    )
    if n < conf.VOLUME_MEDIUM:
        warnings.append(f"Thin sample: only {n} relevant postings. Treat findings as directional.")

    return MergedAnalysis(
        total_fetched=total, analysed_count=n, excluded_irrelevant=total - n, excluded_ids=excluded_ids,
        demand=demand, compensation=comp, skills=skills, competitors=competitors,
        top_titles=demand["top_titles"], experience=experience, facts=facts, warnings=warnings,
        outlook_signal=signal, extraction_methods=dict(methods),
    )
