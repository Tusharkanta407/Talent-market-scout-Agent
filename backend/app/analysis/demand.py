"""Demand & volume metrics, plus a cheap title-relevance heuristic used before the LLM pass."""

from __future__ import annotations

import re
from collections import Counter, defaultdict
from datetime import date
from typing import Any, Iterable, Optional

from ..schemas.job import JobPosting
from ..sources.dedupe import norm_company, norm_title
from ..sources.normalize import today

_SENIORITY_WORDS = {
    "senior", "sr", "junior", "jr", "lead", "principal", "staff", "associate", "intern", "trainee", "fresher",
    "entry", "level", "i", "ii", "iii", "1", "2", "3", "mid", "head", "chief", "the", "and", "of", "for", "with",
}


def _tokens(text: str) -> set[str]:
    return {t for t in re.split(r"[^a-z0-9+#]+", text.lower()) if t and t not in _SENIORITY_WORDS}


def title_relevant(title: str, variants: Iterable[str], exclude: Iterable[str] = ()) -> bool:
    tl = title.lower()
    if any(x and x.lower() in tl for x in exclude):
        return False
    tt = _tokens(title)
    for v in variants:
        vt = _tokens(v)
        if not vt:
            continue
        overlap = len(vt & tt) / len(vt)
        if overlap >= 0.6:
            return True
    return False


def days_old(posted_at: Optional[str], ref: Optional[date] = None) -> Optional[int]:
    if not posted_at:
        return None
    try:
        return max(0, ((ref or today()) - date.fromisoformat(posted_at)).days)
    except ValueError:
        return None


def demand_metrics(postings: list[JobPosting]) -> dict[str, Any]:
    n = len(postings)
    ages = [days_old(p.posted_at) for p in postings]
    known = [a for a in ages if a is not None]
    buckets = {
        "last_7_days": sum(1 for a in known if a <= 7),
        "last_14_days": sum(1 for a in known if a <= 14),
        "last_30_days": sum(1 for a in known if a <= 30),
        "older_than_30_days": sum(1 for a in known if a > 30),
        "unknown_date": n - len(known),
    }

    names: dict[str, str] = {}
    ids_by_company: dict[str, list[str]] = defaultdict(list)
    for p in postings:
        if not p.company:
            continue
        key = norm_company(p.company) or p.company.lower()
        names.setdefault(key, p.company)
        ids_by_company[key].append(p.job_id)
    top_employers = sorted(
        ({"company": names[k], "postings": len(v), "posting_ids": v} for k, v in ids_by_company.items()),
        key=lambda x: (-x["postings"], x["company"]),
    )

    per_source: Counter[str] = Counter()
    for p in postings:
        per_source.update(p.sources)
    multi = sum(1 for p in postings if len(p.sources) > 1)

    modes = Counter(p.work_mode or "unspecified" for p in postings)
    publishers = Counter(p.publisher for p in postings if p.publisher)

    titles: dict[str, Counter[str]] = defaultdict(Counter)
    for p in postings:
        titles[norm_title(p.title)][p.title] += 1
    top_titles = sorted(
        ({"title": c.most_common(1)[0][0], "count": sum(c.values())} for c in titles.values()),
        key=lambda x: -x["count"],
    )[:8]

    return {
        "relevant_postings": n,
        "unique_employers": len(ids_by_company),
        "recency": buckets,
        "median_age_days": sorted(known)[len(known) // 2] if known else None,
        "fresh_share_14d": round(buckets["last_14_days"] / len(known), 3) if known else None,
        "top_employers": top_employers[:10],
        "source_mix": dict(per_source),
        "multi_source_confirmed": multi,
        "work_mode_mix": dict(modes),
        "publisher_mix": dict(publishers.most_common(10)),
        "top_titles": top_titles,
    }
