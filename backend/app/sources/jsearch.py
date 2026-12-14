"""JSearch (RapidAPI, aggregates Google for Jobs / LinkedIn / Indeed ...)."""

from __future__ import annotations

from typing import Any

from ..config import get_settings
from ..schemas.job import JobPosting
from .base import SourceError, SourceResult, cached_get_json
from .normalize import clean_text, detect_work_mode, iso_date

NAME = "jsearch"
URL = "https://jsearch.p.rapidapi.com/search"
PERIOD_MAP = {"HOUR": "hour", "DAY": "day", "WEEK": "week", "MONTH": "month", "YEAR": "year"}


def _date_posted(max_days_old: int) -> str:
    if max_days_old <= 1:
        return "today"
    if max_days_old <= 3:
        return "3days"
    if max_days_old <= 7:
        return "week"
    if max_days_old <= 31:
        return "month"
    return "all"


def normalize(raw: dict[str, Any], query: str = "") -> JobPosting:
    city = raw.get("job_city") or ""
    state = raw.get("job_state") or ""
    country = raw.get("job_country") or ""
    location = raw.get("job_location") or ", ".join(p for p in (city, state, country) if p)
    s_min, s_max = raw.get("job_min_salary"), raw.get("job_max_salary")
    period = PERIOD_MAP.get(str(raw.get("job_salary_period") or "").upper())
    title = clean_text(raw.get("job_title"), 300)
    desc = clean_text(raw.get("job_description"))
    has_salary = bool(s_min or s_max)
    return JobPosting(
        job_id=f"jsearch:{raw.get('job_id')}",
        title=title,
        company=clean_text(raw.get("employer_name"), 200),
        location=location,
        city=city,
        country=country,
        description=desc,
        url=raw.get("job_apply_link") or raw.get("job_google_link") or "",
        sources=[NAME],
        source_ids={NAME: str(raw.get("job_id"))},
        posted_at=iso_date(raw.get("job_posted_at_datetime_utc")),
        work_mode=detect_work_mode(title, desc[:600], is_remote=raw.get("job_is_remote")),
        employment_type=raw.get("job_employment_type"),
        publisher=raw.get("job_publisher") or None,
        salary_min=float(s_min) if s_min else None,
        salary_max=float(s_max) if s_max else None,
        salary_currency=(raw.get("job_salary_currency") or None) if has_salary else None,
        salary_period=period if has_salary else None,
        salary_origin="structured" if has_salary else None,
        matched_query=query,
    )


def search(query: str, location: str, country_code: str, max_days_old: int = 30, pages: int | None = None) -> SourceResult:
    s = get_settings()
    result = SourceResult(source=NAME)
    if not s.jsearch_api_key:
        raise SourceError(NAME, "config", "JSEARCH_RAPIDAPI_KEY not set")
    q = f"{query} in {location}" if location else query
    params: dict[str, Any] = {
        "query": q,
        "page": 1,
        "num_pages": pages or s.jsearch_pages,
        "date_posted": _date_posted(max_days_old),
    }
    if country_code:
        params["country"] = country_code.lower()
    headers = {"x-rapidapi-key": s.jsearch_api_key, "x-rapidapi-host": "jsearch.p.rapidapi.com"}
    data = cached_get_json(NAME, URL, params, headers=headers, result=result)
    if data.get("status") not in (None, "OK"):
        raise SourceError(NAME, "http", str(data.get("error") or data.get("status"))[:200])
    result.postings.extend(normalize(r, query) for r in data.get("data") or [])
    return result
