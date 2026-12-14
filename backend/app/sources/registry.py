"""Fan a single search out to every enabled source in parallel."""

from __future__ import annotations

import logging
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from typing import Callable

from ..schemas.job import JobPosting
from . import adzuna, jsearch, serpapi_google_jobs
from .base import SourceError, SourceResult

log = logging.getLogger(__name__)

SearchFn = Callable[..., SourceResult]

SOURCES: dict[str, SearchFn] = {
    adzuna.NAME: adzuna.search,
    jsearch.NAME: jsearch.search,
    serpapi_google_jobs.NAME: serpapi_google_jobs.search,
}

DISPLAY = {"adzuna": "Adzuna", "jsearch": "JSearch", "serpapi": "SerpApi"}

# A source that fails auth/config is skipped for a while instead of being retried on every query.
_BREAKER_SECONDS = 600
_disabled: dict[str, tuple[float, str]] = {}
_breaker_lock = threading.Lock()


def _tripped(name: str) -> str | None:
    with _breaker_lock:
        entry = _disabled.get(name)
        if entry and entry[0] > time.time():
            return entry[1]
        _disabled.pop(name, None)
        return None


def _trip(name: str, message: str) -> None:
    with _breaker_lock:
        _disabled[name] = (time.time() + _BREAKER_SECONDS, message)


def reset_breakers() -> None:
    with _breaker_lock:
        _disabled.clear()


def source_status() -> dict[str, str]:
    return {n: (_tripped(n) or "ok") for n in SOURCES}


@dataclass
class MultiSourceResult:
    postings: list[JobPosting] = field(default_factory=list)
    per_source: dict[str, int] = field(default_factory=dict)
    calls: dict[str, int] = field(default_factory=dict)
    cache_hits: dict[str, int] = field(default_factory=dict)
    errors: list[str] = field(default_factory=list)
    error_kinds: dict[str, str] = field(default_factory=dict)


def search_all(
    query: str,
    location: str,
    country_code: str,
    max_days_old: int = 30,
    sources: list[str] | None = None,
) -> MultiSourceResult:
    names = [n for n in (sources or list(SOURCES)) if n in SOURCES]
    out = MultiSourceResult()

    def run(name: str) -> tuple[str, SourceResult | None, SourceError | Exception | None]:
        reason = _tripped(name)
        if reason:
            return name, None, SourceError(name, "skipped", f"temporarily disabled after: {reason}")
        try:
            return name, SOURCES[name](query, location, country_code, max_days_old), None
        except SourceError as exc:
            if exc.kind in ("auth", "config"):
                _trip(name, exc.message)
            return name, None, exc
        except Exception as exc:  # never let one source crash the run
            log.exception("source %s failed", name)
            return name, None, exc

    with ThreadPoolExecutor(max_workers=max(1, len(names))) as pool:
        for name, res, err in pool.map(run, names):
            if res is not None:
                out.postings.extend(res.postings)
                out.per_source[name] = len(res.postings)
                out.calls[name] = res.calls
                out.cache_hits[name] = res.cache_hits
            else:
                out.per_source[name] = 0
                kind = err.kind if isinstance(err, SourceError) else "error"
                msg = err.message if isinstance(err, SourceError) else str(err)[:200]
                out.error_kinds[name] = kind
                out.errors.append(f"{DISPLAY.get(name, name)} ({kind}): {msg}")
    return out
