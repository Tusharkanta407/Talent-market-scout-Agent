"""Shared HTTP layer for job sources: disk cache, timeouts, 429 backoff, typed errors."""

from __future__ import annotations

import hashlib
import json
import logging
import time
from dataclasses import dataclass, field
from typing import Any, Optional

import httpx

from ..config import get_settings
from ..schemas.job import JobPosting

log = logging.getLogger(__name__)

SECRET_PARAMS = {"app_key", "app_id", "api_key"}


class SourceError(Exception):
    """kind: config | auth | rate_limit | timeout | http | unsupported | parse"""

    def __init__(self, source: str, kind: str, message: str):
        super().__init__(f"{source}: {kind}: {message}")
        self.source = source
        self.kind = kind
        self.message = message


@dataclass
class SourceResult:
    source: str
    postings: list[JobPosting] = field(default_factory=list)
    calls: int = 0
    cache_hits: int = 0
    errors: list[str] = field(default_factory=list)
    total_available: Optional[int] = None


def _cache_path(source: str, url: str, params: dict[str, Any]):
    safe = {k: v for k, v in sorted(params.items()) if k not in SECRET_PARAMS}
    digest = hashlib.sha256(json.dumps([source, url, safe], sort_keys=True, default=str).encode()).hexdigest()[:24]
    return get_settings().cache_dir / source / f"{digest}.json"


def cached_get_json(
    source: str,
    url: str,
    params: dict[str, Any],
    headers: Optional[dict[str, str]] = None,
    result: Optional[SourceResult] = None,
) -> dict[str, Any]:
    s = get_settings()
    path = _cache_path(source, url, params)
    ttl = s.cache_ttl_hours * 3600
    if ttl > 0 and path.exists() and time.time() - path.stat().st_mtime < ttl:
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            if result is not None:
                result.cache_hits += 1
            return data
        except json.JSONDecodeError:
            path.unlink(missing_ok=True)

    attempts = 3
    last_exc: Optional[Exception] = None
    for attempt in range(attempts):
        try:
            if result is not None:
                result.calls += 1
            resp = httpx.get(url, params=params, headers=headers, timeout=s.source_timeout_s)
        except httpx.TimeoutException:
            last_exc = SourceError(source, "timeout", f"no response within {s.source_timeout_s}s")
            log.warning("%s timeout (attempt %d)", source, attempt + 1)
            if attempt >= 1:  # one retry on timeout; a slow source should not stall the whole run
                break
            continue
        except httpx.HTTPError as exc:
            last_exc = SourceError(source, "http", str(exc)[:200])
            continue

        if resp.status_code == 429:
            retry_after = resp.headers.get("Retry-After")
            wait = min(float(retry_after), 8.0) if retry_after and retry_after.isdigit() else 1.5 * (2**attempt)
            last_exc = SourceError(source, "rate_limit", "HTTP 429 rate limited")
            log.warning("%s rate limited, sleeping %.1fs", source, wait)
            time.sleep(wait)
            continue
        if resp.status_code in (401, 403):
            raise SourceError(source, "auth", f"HTTP {resp.status_code}: {resp.text[:160]}")
        if resp.status_code >= 500:
            last_exc = SourceError(source, "http", f"HTTP {resp.status_code}")
            time.sleep(1.0 * (attempt + 1))
            continue
        if resp.status_code >= 400:
            raise SourceError(source, "http", f"HTTP {resp.status_code}: {resp.text[:160]}")
        try:
            data = resp.json()
        except ValueError:
            raise SourceError(source, "parse", "response was not JSON")
        if ttl > 0:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(json.dumps(data), encoding="utf-8")
        return data

    raise last_exc or SourceError(source, "http", "request failed")
