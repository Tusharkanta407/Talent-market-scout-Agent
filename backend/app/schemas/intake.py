from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field

WorkMode = Literal["onsite", "hybrid", "remote", "any"]


class HiringRequest(BaseModel):
    """What the CSM submits. Only role + location are required; everything else is optional."""

    role: str = Field(..., min_length=1, description="Role / job title as the CSM typed it")
    location: str = Field("", description="City, region or country")
    client_id: Optional[str] = None
    client_name: Optional[str] = None
    seniority: Optional[str] = None
    experience_min: Optional[float] = None
    experience_max: Optional[float] = None
    work_mode: Optional[WorkMode] = None
    currency: Optional[str] = Field(None, description="ISO currency for pay analysis, e.g. INR, USD")
    requirements_text: str = ""
    priority_skills: list[str] = Field(default_factory=list)
    competitors: list[str] = Field(default_factory=list)
    target_budget_min: Optional[float] = None
    target_budget_max: Optional[float] = None
    urgency: Optional[str] = None
    raw_request: str = ""
    require_plan_approval: bool = True
    require_review: bool = True
    ui: dict = Field(default_factory=dict, description="Original UI form payload, echoed back to the frontend")


class ClarifyingQuestion(BaseModel):
    id: str = Field(..., description="Short id like q1")
    question: str
    rationale: str = Field("", description="Why the answer changes the research")
    options: list[str] = Field(default_factory=list, description="2-4 suggested answers")
    field: str = Field("", description="Which request field this resolves: role, location, seniority, ...")


class ClarityAssessment(BaseModel):
    """LLM verdict on whether the request is specific enough to research."""

    is_clear: bool
    reasoning: str = Field(..., description="One or two sentences")
    questions: list[ClarifyingQuestion] = Field(default_factory=list, description="1-3 questions if not clear")
    normalized_role: str = Field(..., description="Specific, searchable job title")
    normalized_location: str = Field(..., description="City/region as it should be searched")
    country_code: str = Field(..., description="ISO 3166 alpha-2 country code, lowercase, e.g. in, us, gb")
    seniority: Optional[str] = None
    experience_min: Optional[float] = None
    experience_max: Optional[float] = None
    currency: str = Field(..., description="ISO 4217 currency used in that country, e.g. INR, USD")
    assumptions: list[str] = Field(default_factory=list, description="Assumptions made to fill gaps")
