"""Salary parsing and normalization. Everything is converted to one currency, annual period.

Rules (documented in README):
- Only disclosed pay is used. Adzuna's predicted salaries are discarded upstream.
- Period factors: hour x2080, day x260, week x52, month x12.
- Unknown period is inferred from magnitude per currency and recorded as an assumption.
- Foreign currency is converted with a fixed reference table (FX_TO_USD), recorded as an assumption.
- Annual values outside a plausible USD-equivalent range are dropped as parsing noise.
"""

from __future__ import annotations

import math
import re
from dataclasses import dataclass, field
from typing import Iterable, Optional

from ..schemas.job import JobPosting

PERIOD_FACTOR = {"hour": 2080, "day": 260, "week": 52, "month": 12, "year": 1}

# Reference rates (USD per 1 unit), approximate, fixed for reproducibility.
FX_TO_USD = {
    "USD": 1.0, "INR": 0.012, "EUR": 1.08, "GBP": 1.27, "SGD": 0.74, "CAD": 0.73, "AUD": 0.66,
    "NZD": 0.60, "CHF": 1.13, "PLN": 0.25, "BRL": 0.18, "MXN": 0.055, "ZAR": 0.054, "AED": 0.27,
    "JPY": 0.0066,
}

PLAUSIBLE_ANNUAL_USD = (1_500.0, 1_500_000.0)

_SYMBOLS = [
    ("S$", "SGD"), ("A$", "AUD"), ("C$", "CAD"), ("NZ$", "NZD"), ("₹", "INR"), ("Rs", "INR"),
    ("INR", "INR"), ("£", "GBP"), ("GBP", "GBP"), ("€", "EUR"), ("EUR", "EUR"), ("USD", "USD"),
    ("SGD", "SGD"), ("CAD", "CAD"), ("AUD", "AUD"), ("$", "USD"),
]

_NUM = re.compile(
    r"(\d+(?:[.,]\d+)*)\s*(k\b|lpa\b|lakhs?\b|lacs?\b|l\b|crores?\b|cr\b|mn\b|m\b)?",
    re.I,
)

_PERIODS = [
    (re.compile(r"\b(per\s+hour|an?\s+hour|/\s*hr|/\s*hour|hourly|ph)\b", re.I), "hour"),
    (re.compile(r"\b(per\s+day|a\s+day|/\s*day|daily)\b", re.I), "day"),
    (re.compile(r"\b(per\s+week|a\s+week|/\s*week|weekly)\b", re.I), "week"),
    (re.compile(r"\b(per\s+month|a\s+month|/\s*month|/\s*mo|monthly|p\.?\s?m\.?)\b", re.I), "month"),
    (re.compile(r"\b(per\s+year|a\s+year|/\s*year|/\s*yr|yearly|annual(ly)?|per\s+annum|p\.?\s?a\.?|lpa|ctc)\b", re.I), "year"),
]


def _detect_currency(text: str) -> Optional[str]:
    for sym, code in _SYMBOLS:
        if sym in text:
            return code
    if re.search(r"\b(lpa|lakhs?|lacs?|crores?|cr)\b", text, re.I) or re.search(r"\d\s*l\b", text, re.I):
        return "INR"
    return None


def _scale(num: float, suffix: Optional[str]) -> float:
    if not suffix:
        return num
    s = suffix.lower()
    if s == "k":
        return num * 1_000
    if s in {"l", "lpa", "lakh", "lakhs", "lac", "lacs"}:
        return num * 100_000
    if s in {"cr", "crore", "crores"}:
        return num * 10_000_000
    if s in {"m", "mn"}:
        return num * 1_000_000
    return num


def parse_salary_text(text: Optional[str]) -> Optional[tuple[float, float, Optional[str], Optional[str]]]:
    """Return (min, max, currency, period) parsed from free text, or None."""
    if not text:
        return None
    t = text.replace("\u2013", "-").replace("\u2014", "-").replace("\u00a0", " ")
    nums: list[tuple[float, Optional[str]]] = []
    for m in _NUM.finditer(t):
        raw, suffix = m.group(1), m.group(2)
        cleaned = raw.replace(",", "")
        if cleaned.count(".") > 1:
            continue
        try:
            value = float(cleaned)
        except ValueError:
            continue
        if value == 0:
            continue
        nums.append((value, suffix))
        if len(nums) == 2:
            break
    if not nums:
        return None
    # "8-12 LPA": suffix on the second number applies to the first as well.
    if len(nums) == 2 and nums[0][1] is None and nums[1][1] is not None:
        nums[0] = (nums[0][0], nums[1][1])
    values = [_scale(v, s) for v, s in nums]
    lo, hi = min(values), max(values)
    period = None
    for rx, p in _PERIODS:
        if rx.search(t):
            period = p
            break
    # Indian convention: lakh / crore figures are annual CTC unless stated otherwise.
    if period is None and any(
        s and s.lower() in {"lpa", "l", "lakh", "lakhs", "lac", "lacs", "cr", "crore", "crores"} for _, s in nums
    ):
        period = "year"
    return lo, hi, _detect_currency(t), period


def infer_period(amount: float, currency: str) -> str:
    """Magnitude-based guess when the source gives no period."""
    usd = amount * FX_TO_USD.get(currency, 1.0)
    if usd < 300:
        return "hour"
    if usd < 15_000 and currency in {"INR"}:
        return "month"
    if usd < 8_000:
        return "month"
    return "year"


def convert(amount: float, from_ccy: str, to_ccy: str) -> Optional[float]:
    if from_ccy == to_ccy:
        return amount
    if from_ccy not in FX_TO_USD or to_ccy not in FX_TO_USD:
        return None
    return amount * FX_TO_USD[from_ccy] / FX_TO_USD[to_ccy]


@dataclass
class SalaryPoint:
    posting_id: str
    annual_min: float
    annual_max: float
    notes: list[str] = field(default_factory=list)

    @property
    def midpoint(self) -> float:
        return (self.annual_min + self.annual_max) / 2


def normalize_posting_salary(posting: JobPosting, target_currency: str, default_currency: str) -> tuple[Optional[SalaryPoint], Optional[str]]:
    """Return (point, rejection_reason)."""
    if not posting.has_salary:
        return None, None
    lo = posting.salary_min if posting.salary_min is not None else posting.salary_max
    hi = posting.salary_max if posting.salary_max is not None else posting.salary_min
    assert lo is not None and hi is not None
    if hi < lo:
        lo, hi = hi, lo
    notes: list[str] = []
    ccy = (posting.salary_currency or default_currency or target_currency).upper()
    if not posting.salary_currency:
        notes.append(f"currency assumed {ccy}")
    period = posting.salary_period
    if period not in PERIOD_FACTOR:
        period = infer_period((lo + hi) / 2, ccy)
        notes.append(f"period inferred as {period}")
    factor = PERIOD_FACTOR[period]
    a_lo, a_hi = lo * factor, hi * factor
    if ccy != target_currency:
        c_lo, c_hi = convert(a_lo, ccy, target_currency), convert(a_hi, ccy, target_currency)
        if c_lo is None or c_hi is None:
            return None, f"unknown currency {ccy}"
        a_lo, a_hi = c_lo, c_hi
        notes.append(f"converted {ccy}->{target_currency}")
    usd_mid = convert((a_lo + a_hi) / 2, target_currency, "USD") or 0
    if not (PLAUSIBLE_ANNUAL_USD[0] <= usd_mid <= PLAUSIBLE_ANNUAL_USD[1]):
        return None, "implausible amount"
    return SalaryPoint(posting.job_id, round(a_lo, 2), round(a_hi, 2), notes), None


def percentile(sorted_values: list[float], p: float) -> float:
    if not sorted_values:
        return math.nan
    idx = (len(sorted_values) - 1) * p
    lo, hi = math.floor(idx), math.ceil(idx)
    if lo == hi:
        return sorted_values[lo]
    return sorted_values[lo] + (sorted_values[hi] - sorted_values[lo]) * (idx - lo)


def histogram(values: Iterable[float], bins: int = 5) -> list[dict]:
    vals = sorted(values)
    if not vals:
        return []
    lo, hi = vals[0], vals[-1]
    if hi == lo:
        return [{"min": lo, "max": hi, "count": len(vals)}]
    width = (hi - lo) / bins
    out = [{"min": lo + i * width, "max": lo + (i + 1) * width, "count": 0} for i in range(bins)]
    for v in vals:
        i = min(int((v - lo) / width), bins - 1)
        out[i]["count"] += 1
    return out


def format_amount(amount: Optional[float], currency: str) -> str:
    if amount is None or (isinstance(amount, float) and math.isnan(amount)):
        return "n/a"
    if currency == "INR":
        return f"₹{amount / 100_000:.1f} LPA"
    symbol = {"USD": "$", "GBP": "£", "EUR": "€", "SGD": "S$", "CAD": "C$", "AUD": "A$"}.get(currency, currency + " ")
    if amount >= 1000:
        return f"{symbol}{amount / 1000:.0f}k"
    return f"{symbol}{amount:.0f}"
