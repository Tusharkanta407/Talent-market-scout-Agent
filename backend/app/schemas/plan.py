from __future__ import annotations

from pydantic import BaseModel, Field


class SearchPlanDraft(BaseModel):
    """LLM output for the plan node. Deterministic defaults are layered on top."""

    title_variants: list[str] = Field(..., description="2-4 job title variants employers actually post")
    location: str = Field(..., description="Location string to search")
    max_days_old: int = Field(30, description="Only postings newer than this many days")
    exclude_keywords: list[str] = Field(default_factory=list, description="Title words that signal a different role")
    rationale: str = Field("", description="One sentence on why these titles/filters")


class SearchPlan(BaseModel):
    title_variants: list[str]
    location: str
    country_code: str
    max_days_old: int = 30
    target_postings: int = 120
    min_postings: int = 25
    competitors: list[str] = Field(default_factory=list)
    exclude_keywords: list[str] = Field(default_factory=list)
    sources: list[str] = Field(default_factory=lambda: ["adzuna", "jsearch", "serpapi"])
    rationale: str = ""
    broaden_level: int = 0

    def queries_for(self, source: str) -> list[str]:
        """Human-readable query strings per source (shown in the plan approval UI)."""
        if source == "adzuna":
            return [f"{t} | where={self.location}" for t in self.title_variants]
        return [f"{t} in {self.location}" for t in self.title_variants]
