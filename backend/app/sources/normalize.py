"""Helpers shared by source normalizers."""

from __future__ import annotations

import html
import re
from datetime import date, datetime, timedelta, timezone
from typing import Optional

_TAG = re.compile(r"<[^>]+>")
_WS = re.compile(r"\s+")

COUNTRY_CURRENCY = {
    "in": "INR", "us": "USD", "gb": "GBP", "uk": "GBP", "ca": "CAD", "au": "AUD", "nz": "NZD",
    "sg": "SGD", "de": "EUR", "fr": "EUR", "es": "EUR", "it": "EUR", "nl": "EUR", "at": "EUR",
    "be": "EUR", "ie": "EUR", "ch": "CHF", "pl": "PLN", "br": "BRL", "mx": "MXN", "za": "ZAR",
    "ae": "AED", "jp": "JPY",
}

DESCRIPTION_LIMIT = 4000


def clean_text(value: Optional[str], limit: int = DESCRIPTION_LIMIT) -> str:
    if not value:
        return ""
    text = _TAG.sub(" ", html.unescape(str(value)))
    text = _WS.sub(" ", text).strip()
    return text[:limit]


def today() -> date:
    return datetime.now(timezone.utc).date()


def iso_date(value: Optional[str]) -> Optional[str]:
    if not value:
        return None
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00")).date().isoformat()
    except ValueError:
        m = re.match(r"(\d{4}-\d{2}-\d{2})", str(value))
        return m.group(1) if m else None


_REL = re.compile(r"(\d+)\+?\s*(minute|hour|day|week|month)s?\s+ago", re.I)


def relative_to_date(text: Optional[str]) -> Optional[str]:
    """'3 days ago' -> ISO date. 'Just posted' / 'today' -> today."""
    if not text:
        return None
    t = text.lower()
    if "just" in t or "today" in t:
        return today().isoformat()
    if "yesterday" in t:
        return (today() - timedelta(days=1)).isoformat()
    m = _REL.search(t)
    if not m:
        return None
    n, unit = int(m.group(1)), m.group(2).lower()
    days = {"minute": 0, "hour": 0, "day": n, "week": 7 * n, "month": 30 * n}[unit]
    return (today() - timedelta(days=days)).isoformat()


def detect_work_mode(*texts: Optional[str], is_remote: Optional[bool] = None) -> Optional[str]:
    if is_remote:
        return "remote"
    blob = " ".join(t for t in texts if t).lower()
    if not blob:
        return None
    if "hybrid" in blob:
        return "hybrid"
    if re.search(r"\b(remote|work from home|wfh)\b", blob):
        return "remote"
    if re.search(r"\b(on-?site|in office|work from office|wfo)\b", blob):
        return "onsite"
    return None
