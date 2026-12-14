"""assess_clarity + clarify (HITL 1, interrupt) nodes."""

from __future__ import annotations

from typing import Any

from langgraph.types import interrupt

from ... import llm
from ...config import get_settings
from ...schemas.intake import ClarifyingQuestion, ClarityAssessment
from ...sources.normalize import COUNTRY_CURRENCY
from ..activity import activity
from ..prompts import CLARITY_SYSTEM
from ..state import TalentScoutState
from .common import log, memory_text, qa_text, request_of

VAGUE_ROLES = {"engineer", "developer", "manager", "analyst", "consultant", "designer", "executive", "associate",
               "specialist", "officer", "lead", "intern"}


def _fallback_assessment(state: TalentScoutState, force: bool) -> ClarityAssessment:
    """Used only if both LLMs fail: simple rules instead of crashing."""
    role, loc = state.get("role", ""), state.get("location", "")
    questions = []
    if role.strip().lower() in VAGUE_ROLES:
        questions.append(ClarifyingQuestion(id="q1", question=f"Which kind of {role} do you mean?",
                                            rationale="The role family changes which postings we search.",
                                            options=[f"Software {role}", f"Data {role}", f"Other {role}"], field="role"))
    if not loc:
        questions.append(ClarifyingQuestion(id="q2", question="Which city or region should we research?",
                                            rationale="Location is required to search job boards.", options=[],
                                            field="location"))
    clear = force or not questions
    return ClarityAssessment(
        is_clear=clear, reasoning="Rule-based check (LLM unavailable).", questions=[] if clear else questions,
        normalized_role=role, normalized_location=loc, country_code="in", currency=state.get("currency") or "INR",
        assumptions=["Clarity assessed by fallback rules because the LLM was unavailable"] if clear else [],
    )


def assess_clarity(state: TalentScoutState) -> dict:
    s = get_settings()
    req = request_of(state)
    rounds = state.get("clarify_rounds", 0)
    force = rounds >= s.max_clarify_rounds
    prompt = (
        f"Hiring request:\n- role: {state.get('role')}\n- location: {state.get('location') or '(missing)'}\n"
        f"- seniority: {req.seniority or 'n/a'}\n- experience: {req.experience_min}-{req.experience_max} years\n"
        f"- work mode: {req.work_mode or 'n/a'}\n- currency requested: {state.get('currency') or 'n/a'}\n"
        f"- notes: {req.requirements_text or 'n/a'}\n- free text: {req.raw_request or 'n/a'}\n\n"
        f"Previous clarifying Q&A:\n{qa_text(state)}\n\nMemory:\n{memory_text(state)}\n\n"
        f"Clarification round: {rounds} of max {s.max_clarify_rounds}. FORCE_DECISION={str(force).lower()}"
    )
    try:
        result: ClarityAssessment = llm.structured(ClarityAssessment).invoke(
            [("system", CLARITY_SYSTEM), ("human", prompt)]
        )
    except Exception as exc:
        log.warning("clarity LLM failed: %s", exc)
        result = _fallback_assessment(state, force)

    if not state.get("location") and not result.normalized_location:
        result.is_clear = False if not force else result.is_clear
    if not result.is_clear and not result.questions:
        result.is_clear = True
        result.assumptions.append("Request treated as clear: no concrete question could be formed")
    if force and not result.is_clear:
        result.is_clear = True
        result.assumptions.append("Proceeding after the maximum clarification rounds with best interpretation")
    result.questions = result.questions[:3]
    for i, q in enumerate(result.questions, 1):
        q.id = q.id or f"q{i}"

    cc = (result.country_code or "").lower()[:2]
    currency = (state.get("currency") or "").upper() or (result.currency or "").upper() or COUNTRY_CURRENCY.get(cc, "USD")
    update: dict[str, Any] = {
        "clarity": result.model_dump(),
        "role": result.normalized_role or state.get("role"),
        "location": result.normalized_location or state.get("location"),
        "country_code": cc or "in",
        "currency": currency,
        "seniority": result.seniority or state.get("seniority"),
        "experience_min": state.get("experience_min") if state.get("experience_min") is not None else result.experience_min,
        "experience_max": state.get("experience_max") if state.get("experience_max") is not None else result.experience_max,
    }
    if result.is_clear:
        update["assumptions"] = result.assumptions
        msg = f"Request is clear: {update['role']} in {update['location']} ({cc.upper()}, {currency})"
        update["activity"] = [activity("assess_clarity", msg, tool="LangGraph", detail=result.reasoning)]
    else:
        update["activity"] = [activity("assess_clarity", f"Request needs clarification ({len(result.questions)} questions)",
                                       tool="LangGraph", status="awaiting_input", detail=result.reasoning)]
    return update


def _normalize_answers(raw: Any, questions: list[dict]) -> list[dict[str, str]]:
    """Accepts {"answers": {...}}, {q_id: answer}, [answers...] or a single string."""
    if isinstance(raw, dict) and "answers" in raw:
        raw = raw["answers"]
    out = []
    for i, q in enumerate(questions):
        ans: Any = None
        if isinstance(raw, dict):
            ans = raw.get(q["id"]) or raw.get(q["question"])
        elif isinstance(raw, list) and i < len(raw):
            ans = raw[i]
        elif isinstance(raw, str) and i == 0:
            ans = raw
        ans = str(ans).strip() if ans is not None else ""
        out.append({"question": q["question"], "answer": ans or "No answer given (use best judgement)"})
    return out


def clarify(state: TalentScoutState) -> dict:
    clarity = state.get("clarity") or {}
    questions = clarity.get("questions") or []
    answers = interrupt({
        "type": "clarification",
        "round": state.get("clarify_rounds", 0) + 1,
        "reasoning": clarity.get("reasoning", ""),
        "questions": questions,
    })
    qa = _normalize_answers(answers, questions)
    return {
        "clarification_qa": qa,
        "clarify_rounds": state.get("clarify_rounds", 0) + 1,
        "status": "running",
        "activity": [activity("clarify", f"CSM answered {len(qa)} clarifying question(s)", tool="LangGraph",
                              detail="; ".join(f"{x['question']} -> {x['answer']}" for x in qa))],
    }
