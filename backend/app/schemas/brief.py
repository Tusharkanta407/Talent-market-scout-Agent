from __future__ import annotations

from typing import Any, Literal, Optional

from pydantic import BaseModel, Field

from .analysis import CompetitorStat, Confidence, SkillStat

OutlookLabel = Literal["Favourable", "Competitive", "Hard to fill"]


# ---- LLM output (prose only; numbers are attached from computed facts) ----


class InsightDraft(BaseModel):
    fact_id: str = Field(..., description="The fact_id this insight is based on (must exist in the facts list)")
    text: str = Field(..., description="One sentence for a client, using only numbers from that fact")


class BriefDraft(BaseModel):
    summary: str = Field(..., description="2-3 sentences on the market for this role and location")
    insights: list[InsightDraft] = Field(..., description="4-8 insights, each tied to one fact_id")
    suggested_title: str = Field(..., description="Job title to advertise, chosen from observed titles")
    title_rationale: str = ""
    recommendation_notes: list[str] = Field(default_factory=list, description="2-4 practical notes for the JD/ad")
    hiring_outlook: OutlookLabel
    outlook_reason: str = Field(..., description="One line citing evidence counts")


# ---- Final brief ----


class Insight(BaseModel):
    fact_id: str
    dimension: str
    text: str
    confidence: Confidence
    evidence_count: int
    base_count: int
    posting_ids: list[str] = Field(default_factory=list)
    confidence_reason: str = ""


class Recommendations(BaseModel):
    suggested_title: str
    title_rationale: str = ""
    salary_band: str
    salary_band_min: Optional[float] = None
    salary_band_max: Optional[float] = None
    currency: str
    period: str = "year"
    salary_band_confidence: Confidence = "Low"
    top_skills: list[str] = Field(default_factory=list)
    notes: list[str] = Field(default_factory=list)


class HiringOutlook(BaseModel):
    outlook: OutlookLabel
    reason: str
    signal: dict[str, Any] = Field(default_factory=dict)


class QA(BaseModel):
    question: str
    answer: str


class RunNotes(BaseModel):
    questions_asked: list[QA] = Field(default_factory=list)
    plan_edits: list[str] = Field(default_factory=list)
    postings_fetched: int = 0
    postings_analysed: int = 0
    postings_excluded: int = 0
    duplicates_removed: int = 0
    sources_used: dict[str, int] = Field(default_factory=dict)
    source_errors: list[str] = Field(default_factory=list)
    fetch_attempts: int = 0
    broaden_steps: list[str] = Field(default_factory=list)
    assumptions: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    models_used: list[str] = Field(default_factory=list)
    batches: int = 0
    extraction_methods: dict[str, int] = Field(default_factory=dict)


class MarketBrief(BaseModel):
    run_id: str
    client_name: Optional[str] = None
    role: str
    location: str
    currency: str
    generated_at: str
    summary: str
    insights: list[Insight]
    recommendations: Recommendations
    hiring_outlook: HiringOutlook
    demand: dict[str, Any] = Field(default_factory=dict)
    compensation: dict[str, Any] = Field(default_factory=dict)
    skills: list[SkillStat] = Field(default_factory=list)
    competitors: list[CompetitorStat] = Field(default_factory=list)
    run_notes: RunNotes = Field(default_factory=RunNotes)
    approved: bool = False
    approved_at: Optional[str] = None
    corrections: list[str] = Field(default_factory=list)
