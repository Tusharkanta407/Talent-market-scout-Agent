from __future__ import annotations

from typing import Optional

from pydantic import BaseModel, Field


class JobPosting(BaseModel):
    """One real posting, normalized across Adzuna / JSearch / SerpAPI. Missing data stays None."""

    job_id: str
    title: str
    company: str = ""
    location: str = ""
    city: str = ""
    country: str = ""
    description: str = ""
    url: str = ""
    sources: list[str] = Field(default_factory=list)
    source_ids: dict[str, str] = Field(default_factory=dict)
    posted_at: Optional[str] = Field(None, description="ISO date YYYY-MM-DD")
    work_mode: Optional[str] = None
    employment_type: Optional[str] = None
    publisher: Optional[str] = Field(None, description="Job board / site the ad was published on, when known")

    # Pay exactly as disclosed by the source (never predicted / estimated).
    salary_min: Optional[float] = None
    salary_max: Optional[float] = None
    salary_currency: Optional[str] = None
    salary_period: Optional[str] = Field(None, description="hour | day | week | month | year")
    salary_text: Optional[str] = None
    salary_origin: Optional[str] = Field(None, description="structured | text | description_quote")

    matched_query: str = ""

    @property
    def has_salary(self) -> bool:
        return self.salary_min is not None or self.salary_max is not None
