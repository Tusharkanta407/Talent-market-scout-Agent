"""Offline fixtures: fake LLM (schema-aware) and fake job sources. No network, no API cost."""

from __future__ import annotations

import os
import random
import sys
from pathlib import Path
from typing import Any, Callable

import pytest
from langchain_core.runnables import RunnableLambda

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ["CACHE_TTL_HOURS"] = "0"

from app import llm  # noqa: E402
from app.schemas.analysis import BatchExtraction, PostingExtraction  # noqa: E402
from app.schemas.brief import BriefDraft, InsightDraft  # noqa: E402
from app.schemas.intake import ClarifyingQuestion, ClarityAssessment  # noqa: E402
from app.schemas.job import JobPosting  # noqa: E402
from app.schemas.plan import SearchPlanDraft  # noqa: E402
from app.sources import registry  # noqa: E402
from app.sources.base import SourceError, SourceResult  # noqa: E402


def _text(messages: Any) -> str:
    return "\n".join(m[1] if isinstance(m, tuple) else str(getattr(m, "content", m)) for m in messages)


class FakeLLM:
    """Responds per output schema. Tests override `clarity` to script the HITL path."""

    def __init__(self) -> None:
        self.calls: dict[str, int] = {}
        self.fail_all = False
        self.clarity: Callable[[str], ClarityAssessment] = self.default_clarity

    @staticmethod
    def default_clarity(prompt: str) -> ClarityAssessment:
        vague = "role: Engineer\n" in prompt and "Software Engineer" not in prompt
        return ClarityAssessment(
            is_clear=not vague, reasoning="fake",
            questions=[ClarifyingQuestion(id="q1", question="Which kind of engineer?", options=["Software Engineer", "Civil Engineer"], field="role")] if vague else [],
            normalized_role="Software Engineer" if "Software Engineer" in prompt else prompt.split("role: ")[1].split("\n")[0],
            normalized_location="Austin" if "Texas" in prompt else prompt.split("location: ")[1].split("\n")[0],
            country_code="us" if "Texas" in prompt or "Austin" in prompt else "in",
            currency="USD" if "Texas" in prompt or "Austin" in prompt else "INR",
        )

    def respond(self, schema: type, messages: Any):
        self.calls[schema.__name__] = self.calls.get(schema.__name__, 0) + 1
        if self.fail_all:
            raise RuntimeError("LLM down")
        prompt = _text(messages)
        if schema is ClarityAssessment:
            return self.clarity(prompt)
        if schema is SearchPlanDraft:
            role = prompt.split("Role: ")[1].split("\n")[0]
            return SearchPlanDraft(title_variants=[role, f"{role} II"], location=prompt.split("Location: ")[1].split(" (")[0])
        if schema is BatchExtraction:
            ids = [line.split("]")[0][1:] for line in prompt.splitlines() if line.startswith("[")]
            return BatchExtraction(items=[PostingExtraction(posting_id=i, is_relevant=True,
                                                            skills=["Python", "postgres", "PostgreSQL", "SQL"])
                                          for i in ids])
        if schema is BriefDraft:
            fact_ids = [line.split(" [")[0][2:] for line in prompt.splitlines() if line.startswith("- ") and " [" in line]
            return BriefDraft(summary="Fake summary.", insights=[InsightDraft(fact_id=f, text=f"Insight {f}") for f in fact_ids[:6]]
                              + [InsightDraft(fact_id="made_up", text="should be dropped")],
                              suggested_title="Data Analyst", hiring_outlook="Competitive", outlook_reason="fake reason")
        # Broaden / refine / chat models: let nodes use their own fallbacks.
        raise RuntimeError(f"no fake for {schema.__name__}")


@pytest.fixture
def fake_llm(monkeypatch):
    fake = FakeLLM()
    monkeypatch.setattr(llm, "structured", lambda schema, temperature=0.0: RunnableLambda(lambda m: fake.respond(schema, m)))

    def no_tools(tools, temperature=0.0):
        raise RuntimeError("tool calling disabled in tests")  # exercises the deterministic fetch fallback

    monkeypatch.setattr(llm, "with_tools", no_tools)
    monkeypatch.setattr(llm, "models_in_use", lambda: ["fake"])
    return fake


def make_postings(n: int, source: str, *, title: str = "Data Analyst", salary_every: int = 3, offset: int = 0) -> list[JobPosting]:
    rnd = random.Random(n + offset)
    out = []
    for i in range(offset, offset + n):
        has_pay = i % salary_every == 0
        lo = rnd.randint(6, 12) * 100_000
        out.append(JobPosting(
            job_id=f"{source}:{i}", title=title, company=f"Company {i}", location="Bangalore, Karnataka",
            city="Bangalore", description="We need SQL, Python and Postgres skills. Power BI is a plus.",
            sources=[source], source_ids={source: str(i)}, posted_at="2026-12-10",
            salary_min=lo if has_pay else None, salary_max=lo + 300_000 if has_pay else None,
            salary_currency="INR" if has_pay else None, salary_period="year" if has_pay else None,
            salary_origin="structured" if has_pay else None,
        ))
    return out


@pytest.fixture
def fake_sources(monkeypatch):
    """Configure per-test: fake_sources['n'] postings per query, fake_sources['fail'] = {source: kind}."""
    cfg: dict[str, Any] = {"n": 30, "fail": {}, "calls": 0}

    def make(name: str):
        def search(query, location, country_code, max_days_old=30, pages=None):
            cfg["calls"] += 1
            if name in cfg["fail"]:
                raise SourceError(name, cfg["fail"][name], "simulated failure")
            offset = abs(hash(query)) % 1000 * 10
            return SourceResult(source=name, postings=make_postings(cfg["n"], name, offset=offset), calls=1)
        return search

    monkeypatch.setattr(registry, "SOURCES", {n: make(n) for n in ("adzuna", "jsearch", "serpapi")})
    registry.reset_breakers()
    yield cfg
    registry.reset_breakers()
