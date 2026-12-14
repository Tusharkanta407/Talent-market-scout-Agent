"""Adzuna Jobs API: https://developer.adzuna.com/"""

from __future__ import annotations

import re
from typing import Any

from ..config import get_settings
from ..schemas.job import JobPosting
from .base import SourceError, SourceResult, cached_get_json
from .normalize import COUNTRY_CURRENCY, clean_text, detect_work_mode, iso_date

# Adzuna appends the app id as utm_source; keep it out of stored evidence.
_UTM = re.compile(r"(?<=[?&])utm_[a-z]+=[^&]*&?")

NAME = "adzuna"
SUPPORTED_COUNTRIES = {
    "gb", "us", "at", "au", "be", "br", "ca", "ch", "de", "es", "fr", "in", "it", "mx", "nl", "nz", "pl", "sg", "za",
}
BASE = "https://api.adzuna.com/v1/api/jobs/{cc}/search/{page}"


def normalize(raw: dict[str, Any], country_code: str, query: str = "") -> JobPosting:
    area = (raw.get("location") or {}).get("area") or []
    predicted = str(raw.get("salary_is_predicted", "0")) == "1"
    s_min = raw.get("salary_min") if not predicted else None
    s_max = raw.get("salary_max") if not predicted else None
    title = clean_text(raw.get("title"), 300)
    desc = clean_text(raw.get("description"))
    return JobPosting(
        job_id=f"adzuna:{raw.get('id')}",
        title=title,
        company=clean_text((raw.get("company") or {}).get("display_name"), 200),
        location=clean_text((raw.get("location") or {}).get("display_name"), 200),
        city=area[-1] if len(area) >= 3 else (area[-1] if area else ""),
        country=area[0] if area else country_code.upper(),
        description=desc,
        url=_UTM.sub("", raw.get("redirect_url") or "").replace("?&", "?").rstrip("?&"),
        sources=[NAME],
        source_ids={NAME: str(raw.get("id"))},
        posted_at=iso_date(raw.get("created")),
        work_mode=detect_work_mode(title, desc[:600]),
        employment_type=raw.get("contract_time") or raw.get("contract_type"),
        publisher="Adzuna",
        salary_min=float(s_min) if s_min else None,
        salary_max=float(s_max) if s_max else None,
        salary_currency=COUNTRY_CURRENCY.get(country_code) if (s_min or s_max) else None,
        salary_period="year" if (s_min or s_max) else None,
        salary_origin="structured" if (s_min or s_max) else None,
        matched_query=query,
    )


def search(query: str, location: str, country_code: str, max_days_old: int = 30, pages: int | None = None) -> SourceResult:
    s = get_settings()
    result = SourceResult(source=NAME)
    if not (s.adzuna_app_id and s.adzuna_app_key):
        raise SourceError(NAME, "config", "ADZUNA_APP_ID / ADZUNA_APP_KEY not set")
    cc = (country_code or "").lower()
    if cc not in SUPPORTED_COUNTRIES:
        raise SourceError(NAME, "unsupported", f"country '{cc}' not covered by Adzuna")
    for page in range(1, (pages or s.adzuna_pages) + 1):
        params = {
            "app_id": s.adzuna_app_id,
            "app_key": s.adzuna_app_key,
            "what": query,
            "results_per_page": 50,
            "max_days_old": max_days_old,
            "content-type": "application/json",
        }
        if location and location.lower() not in {"remote", "anywhere"}:
            params["where"] = location
        data = cached_get_json(NAME, BASE.format(cc=cc, page=page), params, result=result)
        result.total_available = data.get("count")
        rows = data.get("results") or []
        result.postings.extend(normalize(r, cc, query) for r in rows)
        if len(rows) < 50:
            break
    return result
