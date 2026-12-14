"""Hiring outlook from demand signals.

Job postings measure employer demand, not candidate supply, so this is a demand-pressure proxy
(stated as a limitation in the brief). Points:
  volume:        >=100 relevant postings +2, >=40 +1
  breadth:       >=30 distinct employers +2, >=12 +1
  freshness:     >=50% posted in the last 14 days +1
  seniority:     requested experience >= 5 years +1 (senior pools are smaller)
  budget gap:    client budget max below market median +1
Score <=2 Favourable, 3-4 Competitive, >=5 Hard to fill.
"""

from __future__ import annotations

from typing import Any, Optional

from ..schemas.brief import OutlookLabel


def score(
    n: int,
    unique_employers: int,
    fresh_share: Optional[float],
    experience_min: Optional[float],
    budget_max: Optional[float],
    market_median: Optional[float],
) -> dict[str, Any]:
    points = 0
    reasons: list[str] = []
    if n >= 100:
        points += 2
        reasons.append(f"high volume ({n} postings)")
    elif n >= 40:
        points += 1
        reasons.append(f"moderate volume ({n} postings)")
    else:
        reasons.append(f"low volume ({n} postings)")
    if unique_employers >= 30:
        points += 2
        reasons.append(f"{unique_employers} employers competing")
    elif unique_employers >= 12:
        points += 1
        reasons.append(f"{unique_employers} employers hiring")
    if fresh_share is not None and fresh_share >= 0.5:
        points += 1
        reasons.append(f"{round(fresh_share * 100)}% posted in last 14 days")
    if experience_min is not None and experience_min >= 5:
        points += 1
        reasons.append("senior profile (5+ yrs)")
    if budget_max and market_median and budget_max < market_median:
        points += 1
        reasons.append("client budget below market median")
    label: OutlookLabel = "Favourable" if points <= 2 else "Competitive" if points <= 4 else "Hard to fill"
    return {"label": label, "points": points, "reasons": reasons}
