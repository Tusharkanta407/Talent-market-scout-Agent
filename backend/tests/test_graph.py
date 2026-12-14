"""Graph behaviour with a fake LLM + fake sources: HITL pause/resume, retries, Send fan-out, failures."""

from __future__ import annotations

import math

import pytest
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.store.memory import InMemoryStore
from langgraph.types import Command, Send

from app.config import get_settings
from app.graph.builder import build_graph
from app.graph.routing import make_batches, route_after_coverage
from app.schemas.brief import MarketBrief


def _graph():
    return build_graph(InMemorySaver(), InMemoryStore())


def _cfg(tid: str):
    return {"configurable": {"thread_id": tid}, "recursion_limit": 100}


def _interrupt(g, cfg):
    snap = g.get_state(cfg)
    return snap.interrupts[0].value if snap.interrupts else None


def test_ambiguous_request_pauses_and_resumes_on_same_thread(fake_llm, fake_sources):
    g, cfg = _graph(), _cfg("amb")
    g.invoke({"request": {"role": "Engineer", "location": "Texas"}}, cfg)
    pending = _interrupt(g, cfg)
    assert pending["type"] == "clarification" and pending["questions"][0]["id"] == "q1"

    g.invoke(Command(resume={"answers": {"q1": "Software Engineer"}}), cfg)
    pending = _interrupt(g, cfg)
    assert pending["type"] == "plan_approval"
    assert g.get_state(cfg).values["role"] == "Software Engineer"

    g.invoke(Command(resume={"action": "edit", "plan": {"max_days_old": 14}}), cfg)
    pending = _interrupt(g, cfg)
    assert pending["type"] == "brief_review"

    g.invoke(Command(resume={"action": "approve"}), cfg)
    v = g.get_state(cfg).values
    assert v["status"] == "completed"
    brief = MarketBrief(**v["brief"])
    assert brief.approved
    assert brief.run_notes.questions_asked[0].answer == "Software Engineer"
    assert any("max_days_old" in e for e in brief.run_notes.plan_edits)


def test_clear_request_skips_clarification(fake_llm, fake_sources):
    g, cfg = _graph(), _cfg("clear")
    g.invoke({"request": {"role": "Data Analyst", "location": "Bangalore", "require_plan_approval": False,
                          "require_review": False}}, cfg)
    v = g.get_state(cfg).values
    assert v["status"] == "completed" and not v.get("clarification_qa")
    brief = MarketBrief(**v["brief"])
    assert {i.dimension for i in brief.insights} >= {"demand", "compensation", "skills"}
    assert all(i.fact_id != "made_up" for i in brief.insights)  # hallucinated fact ids are dropped
    assert brief.hiring_outlook.outlook in ("Favourable", "Competitive", "Hard to fill")
    skills = {s.skill: s.count for s in brief.skills}
    assert skills["PostgreSQL"] == brief.run_notes.postings_analysed  # postgres + PostgreSQL counted once


def test_too_few_postings_broadens_at_most_twice_then_continues(fake_llm, fake_sources):
    fake_sources["n"] = 2
    g, cfg = _graph(), _cfg("thin")
    g.invoke({"request": {"role": "Data Analyst", "location": "Bangalore", "require_plan_approval": False,
                          "require_review": False}}, cfg)
    v = g.get_state(cfg).values
    assert v["fetch_attempts"] == 1 + get_settings().max_fetch_retries
    assert len(v["broaden_history"]) == get_settings().max_fetch_retries
    brief = MarketBrief(**v["brief"])
    assert any("retries exhausted" in w for w in brief.run_notes.warnings)
    assert len(brief.run_notes.broaden_steps) == 2


def test_failing_source_does_not_crash_run(fake_llm, fake_sources):
    fake_sources["fail"] = {"jsearch": "rate_limit", "serpapi": "auth"}
    g, cfg = _graph(), _cfg("fail")
    g.invoke({"request": {"role": "Data Analyst", "location": "Bangalore", "require_plan_approval": False,
                          "require_review": False}}, cfg)
    brief = MarketBrief(**g.get_state(cfg).values["brief"])
    errs = " ".join(brief.run_notes.source_errors)
    assert "rate_limit" in errs and "auth" in errs
    assert brief.run_notes.sources_used.get("Adzuna", 0) > 0


def test_more_than_200_postings_fan_out_in_batches(fake_llm, fake_sources):
    fake_sources["n"] = 120  # 2 variants x 2 working... -> > 200 unique postings
    g, cfg = _graph(), _cfg("big")
    g.invoke({"request": {"role": "Data Analyst", "location": "Bangalore", "require_plan_approval": False,
                          "require_review": False}}, cfg)
    v = g.get_state(cfg).values
    n = len(v["postings"])
    assert n > 200
    assert len(v["batch_results"]) == math.ceil(n / get_settings().batch_size)
    assert MarketBrief(**v["brief"]).run_notes.postings_analysed == n


def test_llm_outage_still_produces_brief(fake_llm, fake_sources):
    fake_llm.fail_all = True
    g, cfg = _graph(), _cfg("down")
    g.invoke({"request": {"role": "Data Analyst", "location": "Bangalore", "require_plan_approval": False,
                          "require_review": False}}, cfg)
    v = g.get_state(cfg).values
    brief = MarketBrief(**v["brief"])
    assert brief.run_notes.models_used == ["deterministic-template"]
    assert brief.run_notes.extraction_methods.get("keyword_fallback", 0) >= 1
    assert brief.insights


def test_refine_loops_back_to_plan_approval(fake_llm, fake_sources):
    g, cfg = _graph(), _cfg("refine")
    g.invoke({"request": {"role": "Data Analyst", "location": "Bangalore", "require_plan_approval": False}}, cfg)
    assert _interrupt(g, cfg)["type"] == "brief_review"
    g.invoke(Command(resume={"action": "refine", "instruction": "Compare with Uber"}), cfg)
    v = g.get_state(cfg).values
    assert "Uber" in v["plan"]["competitors"] and v["refinements"] == ["Compare with Uber"]
    assert _interrupt(g, cfg)["type"] == "brief_review"  # plan auto-approved here, re-ran to a fresh brief


def test_routing_functions():
    s = get_settings()
    assert route_after_coverage({"enough_postings": False, "fetch_attempts": 1, "postings": []}) == "broaden_plan"
    assert route_after_coverage({"enough_postings": False, "fetch_attempts": 1 + s.max_fetch_retries,
                                 "postings": []}) == "merge_analysis"
    sends = make_batches({"postings": [{"job_id": str(i)} for i in range(230)], "role": "x", "plan": {"title_variants": ["x"]}})
    assert len(sends) == math.ceil(230 / s.batch_size) and all(isinstance(x, Send) for x in sends)
    assert sum(len(x.arg["postings"]) for x in sends) == 230


@pytest.mark.parametrize("answer", ["", "not sure"])
def test_vague_answer_does_not_loop_forever(fake_llm, fake_sources, answer):
    from app.schemas.intake import ClarifyingQuestion, ClarityAssessment

    def always_vague(prompt: str) -> ClarityAssessment:
        force = "FORCE_DECISION=true" in prompt
        return ClarityAssessment(is_clear=force, reasoning="vague", normalized_role="Engineer", normalized_location="Texas",
                                 country_code="us", currency="USD",
                                 questions=[] if force else [ClarifyingQuestion(id="q1", question="Which engineer?")])

    fake_llm.clarity = always_vague
    g, cfg = _graph(), _cfg(f"vague-{answer or 'blank'}")
    g.invoke({"request": {"role": "Engineer", "location": "Texas"}}, cfg)
    for _ in range(get_settings().max_clarify_rounds):
        assert _interrupt(g, cfg)["type"] == "clarification"
        g.invoke(Command(resume={"answers": {"q1": answer}}), cfg)
    assert _interrupt(g, cfg)["type"] == "plan_approval"
