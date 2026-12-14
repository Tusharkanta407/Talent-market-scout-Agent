"""Confidence tags. Thresholds are deliberately simple so they can be explained and audited.

Why these numbers:
- 50+ postings is roughly where top-skill shares stop swinging by more than ~10 points between
  re-runs; under 20 a single employer posting several near-identical ads can dominate.
- Salary needs both an absolute count (30 disclosed points gives a stable median/IQR) and a
  disclosure rate (if only a small share discloses, the disclosers may not be representative).
"""

from __future__ import annotations

from ..schemas.analysis import Confidence

VOLUME_HIGH, VOLUME_MEDIUM = 50, 20
SKILL_HIGH_SHARE, SKILL_MEDIUM_SHARE = 0.30, 0.20
SALARY_HIGH_N, SALARY_HIGH_RATE, SALARY_MEDIUM_N = 30, 0.25, 10


def volume(n: int) -> tuple[Confidence, str]:
    if n >= VOLUME_HIGH:
        return "High", f"{n} postings (>= {VOLUME_HIGH})"
    if n >= VOLUME_MEDIUM:
        return "Medium", f"{n} postings ({VOLUME_MEDIUM}-{VOLUME_HIGH - 1})"
    return "Low", f"only {n} postings (< {VOLUME_MEDIUM})"


def skill(n_base: int, share: float) -> tuple[Confidence, str]:
    pct = round(share * 100)
    if n_base >= VOLUME_HIGH and share >= SKILL_HIGH_SHARE:
        return "High", f"in {pct}% of {n_base} postings"
    if n_base >= VOLUME_MEDIUM and share >= SKILL_MEDIUM_SHARE:
        return "Medium", f"in {pct}% of {n_base} postings"
    return "Low", f"in {pct}% of {n_base} postings (thin or minority signal)"


def salary(n_disclosed: int, rate: float) -> tuple[Confidence, str]:
    pct = round(rate * 100)
    if n_disclosed >= SALARY_HIGH_N and rate >= SALARY_HIGH_RATE:
        return "High", f"{n_disclosed} postings disclose pay ({pct}%)"
    if n_disclosed >= SALARY_MEDIUM_N:
        return "Medium", f"{n_disclosed} postings disclose pay ({pct}%); disclosers may not be representative"
    return "Low", f"only {n_disclosed} postings disclose pay ({pct}%)"


def count_based(n: int, high: int = 10, medium: int = 4) -> tuple[Confidence, str]:
    if n >= high:
        return "High", f"{n} postings"
    if n >= medium:
        return "Medium", f"{n} postings"
    return "Low", f"only {n} postings"
