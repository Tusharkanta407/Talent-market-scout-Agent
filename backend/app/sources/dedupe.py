"""Cross-source deduplication: the same job seen on several sources is counted once."""

from __future__ import annotations

import re
from typing import Iterable

from ..schemas.job import JobPosting

CITY_ALIASES = {
    "bengaluru": "bangalore", "gurugram": "gurgaon", "bombay": "mumbai", "madras": "chennai",
    "calcutta": "kolkata", "new delhi": "delhi", "nyc": "new york", "new york city": "new york",
    "sf": "san francisco",
}
COMPANY_SUFFIXES = re.compile(
    r"\b(private|pvt|limited|ltd|inc|llc|llp|corp|corporation|co|company|gmbh|plc|technologies|technology|"
    r"solutions|services|india|global)\b\.?",
    re.I,
)
_NON_ALNUM = re.compile(r"[^a-z0-9]+")
_TITLE_NOISE = re.compile(r"\(.*?\)|\[.*?\]|\b(urgent|hiring|immediate joiner|wfh|remote|hybrid|onsite)\b", re.I)


def norm_company(name: str) -> str:
    n = COMPANY_SUFFIXES.sub(" ", name.lower())
    return _NON_ALNUM.sub(" ", n).strip()


def norm_title(title: str) -> str:
    t = _TITLE_NOISE.sub(" ", title.lower())
    return _NON_ALNUM.sub(" ", t).strip()


def norm_city(posting: JobPosting) -> str:
    raw = (posting.city or posting.location.split(",")[0]).lower().strip()
    raw = _NON_ALNUM.sub(" ", raw).strip()
    return CITY_ALIASES.get(raw, raw)


def dedupe_key(p: JobPosting) -> str:
    return f"{norm_title(p.title)}|{norm_company(p.company)}|{norm_city(p)}"


def _url_key(url: str) -> str:
    if not url:
        return ""
    return url.split("?")[0].rstrip("/").lower()


def _merge(keep: JobPosting, other: JobPosting) -> JobPosting:
    data = keep.model_copy(deep=True)
    for s in other.sources:
        if s not in data.sources:
            data.sources.append(s)
    data.source_ids.update(other.source_ids)
    if not data.has_salary and other.has_salary:
        for f in ("salary_min", "salary_max", "salary_currency", "salary_period", "salary_text", "salary_origin"):
            setattr(data, f, getattr(other, f))
    if len(other.description) > len(data.description):
        data.description = other.description
    if not data.posted_at or (other.posted_at and other.posted_at < data.posted_at):
        data.posted_at = other.posted_at or data.posted_at
    data.url = data.url or other.url
    data.work_mode = data.work_mode or other.work_mode
    if (not data.publisher or data.publisher == "Adzuna") and other.publisher:
        data.publisher = other.publisher
    return data


def dedupe(postings: Iterable[JobPosting]) -> tuple[list[JobPosting], int]:
    """Return (unique postings, number of duplicates removed). Order of first appearance is kept."""
    by_key: dict[str, int] = {}
    by_url: dict[str, int] = {}
    by_id: dict[str, int] = {}
    out: list[JobPosting] = []
    removed = 0
    for p in postings:
        k, u = dedupe_key(p), _url_key(p.url)
        idx = by_id.get(p.job_id)
        if idx is None:
            idx = by_key.get(k)
        if idx is None and u:
            idx = by_url.get(u)
        if idx is not None:
            out[idx] = _merge(out[idx], p)
            removed += 1
        else:
            idx = len(out)
            out.append(p)
        by_key.setdefault(k, idx)
        by_id.setdefault(p.job_id, idx)
        if u:
            by_url.setdefault(u, idx)
    return out, removed
