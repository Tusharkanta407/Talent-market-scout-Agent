from __future__ import annotations

from typing import Any, Literal, Optional

from pydantic import BaseModel, Field

Confidence = Literal["High", "Medium", "Low"]


class PostingExtraction(BaseModel):
    posting_id: str
    is_relevant: bool = Field(..., description="Is this posting actually the requested role?")
    skills: list[str] = Field(default_factory=list, description="Concrete skills/tools explicitly required")
    experience_min: Optional[float] = None
    experience_max: Optional[float] = None
    seniority: Optional[str] = Field(None, description="intern | junior | mid | senior | lead | manager")
    salary_quote: Optional[str] = Field(
        None, description="Exact salary text copied verbatim from the description, or null"
    )


class BatchExtraction(BaseModel):
    items: list[PostingExtraction]


class BatchResult(BaseModel):
    batch_index: int
    posting_ids: list[str]
    extractions: list[PostingExtraction]
    method: Literal["llm", "keyword_fallback"] = "llm"
    error: Optional[str] = None


class Fact(BaseModel):
    """A computed, evidence-backed finding. The LLM may phrase it but cannot change its numbers."""

    fact_id: str
    dimension: Literal["demand", "compensation", "skills", "competitors", "coverage"]
    statement: str
    evidence_count: int
    base_count: int
    posting_ids: list[str] = Field(default_factory=list)
    confidence: Confidence
    confidence_reason: str = ""
    data: dict[str, Any] = Field(default_factory=dict)


class SkillStat(BaseModel):
    skill: str
    count: int
    share: float
    category: str = "Core"
    posting_ids: list[str] = Field(default_factory=list)


class CompetitorStat(BaseModel):
    company: str
    postings: int
    posting_ids: list[str] = Field(default_factory=list)
    salary_disclosed: int = 0
    median_salary: Optional[float] = None
    top_skills: list[str] = Field(default_factory=list)
    top_titles: list[str] = Field(default_factory=list)
    found: bool = True


class MergedAnalysis(BaseModel):
    total_fetched: int
    analysed_count: int
    excluded_irrelevant: int
    excluded_ids: list[str] = Field(default_factory=list)
    demand: dict[str, Any] = Field(default_factory=dict)
    compensation: dict[str, Any] = Field(default_factory=dict)
    skills: list[SkillStat] = Field(default_factory=list)
    competitors: list[CompetitorStat] = Field(default_factory=list)
    top_titles: list[dict[str, Any]] = Field(default_factory=list)
    experience: dict[str, Any] = Field(default_factory=dict)
    facts: list[Fact] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    outlook_signal: dict[str, Any] = Field(default_factory=dict)
    extraction_methods: dict[str, int] = Field(default_factory=dict)
