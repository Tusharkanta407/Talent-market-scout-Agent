"""SerpAPI Google Jobs engine: https://serpapi.com/google-jobs-api"""

from __future__ import annotations

import hashlib
from typing import Any

from ..analysis.salary import parse_salary_text
from ..config import get_settings
from ..schemas.job import JobPosting
from .base import SourceError, SourceResult, cached_get_json
from .normalize import clean_text, detect_work_mode, relative_to_date

NAME = "serpapi"
URL = "https://serpapi.com/search.json"


def normalize(raw: dict[str, Any], query: str = "") -> JobPosting:
    ext = raw.get("detected_extensions") or {}
    title = clean_text(raw.get("title"), 300)
    desc = clean_text(raw.get("description"))
    salary_text = ext.get("salary")
    parsed = parse_salary_text(salary_text) if salary_text else None
    apply = raw.get("apply_options") or []
    url = raw.get("source_link") or (apply[0].get("link") if apply else "") or raw.get("share_link") or ""
    raw_id = str(raw.get("job_id") or f"{title}|{raw.get('company_name')}|{raw.get('location')}")
    jid = hashlib.sha1(raw_id.encode()).hexdigest()[:16]
    location = clean_text(raw.get("location"), 200)
    return JobPosting(
        job_id=f"serpapi:{jid}",
        title=title,
        company=clean_text(raw.get("company_name"), 200),
        location=location,
        city=location.split(",")[0].strip() if location else "",
        description=desc,
        url=url,
        sources=[NAME],
        source_ids={NAME: jid},
        posted_at=relative_to_date(ext.get("posted_at")),
        work_mode=detect_work_mode(title, location, desc[:600], is_remote=ext.get("work_from_home")),
        employment_type=ext.get("schedule_type"),
        publisher=(raw.get("via") or "").removeprefix("via ").strip() or None,
        salary_min=parsed[0] if parsed else None,
        salary_max=parsed[1] if parsed else None,
        salary_currency=parsed[2] if parsed else None,
        salary_period=parsed[3] if parsed else None,
        salary_text=salary_text,
        salary_origin="text" if parsed else None,
        matched_query=query,
    )


def search(query: str, location: str, country_code: str, max_days_old: int = 30, pages: int | None = None) -> SourceResult:
    s = get_settings()
    result = SourceResult(source=NAME)
    if not s.serpapi_api_key:
        raise SourceError(NAME, "config", "SERPAPI_API_KEY not set")
    params: dict[str, Any] = {
        "engine": "google_jobs",
        "q": f"{query} {location}".strip(),
        "hl": "en",
        "api_key": s.serpapi_api_key,
    }
    if country_code:
        params["gl"] = country_code.lower()
    if max_days_old <= 31:
        chip = "today" if max_days_old <= 1 else "3days" if max_days_old <= 3 else "week" if max_days_old <= 7 else "month"
        params["chips"] = f"date_posted:{chip}"
    for _ in range(pages or s.serpapi_pages):
        data = cached_get_json(NAME, URL, params, result=result)
        if data.get("error"):
            msg = str(data["error"])
            if "hasn't returned any results" in msg:
                break
            raise SourceError(NAME, "http", msg[:200])
        rows = data.get("jobs_results") or []
        result.postings.extend(normalize(r, query) for r in rows)
        token = (data.get("serpapi_pagination") or {}).get("next_page_token")
        if not token or not rows:
            break
        params = {**params, "next_page_token": token}
    return result
