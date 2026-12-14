from __future__ import annotations

import logging
from typing import Optional

from langgraph.config import get_store
from langgraph.store.base import BaseStore

from ...schemas.intake import HiringRequest
from ...schemas.plan import SearchPlan
from ..state import TalentScoutState

log = logging.getLogger("talentscout.graph")


def store_or_none() -> Optional[BaseStore]:
    try:
        return get_store()
    except Exception:
        return None


def request_of(state: TalentScoutState) -> HiringRequest:
    return HiringRequest(**(state.get("request") or {"role": state.get("role", "")}))


def plan_of(state: TalentScoutState) -> SearchPlan:
    return SearchPlan(**state["plan"])


def qa_text(state: TalentScoutState) -> str:
    qa = state.get("clarification_qa") or []
    return "\n".join(f"Q: {x['question']}\nA: {x['answer']}" for x in qa) or "None"


def memory_text(state: TalentScoutState) -> str:
    mc = state.get("memory_context") or {}
    parts = []
    if mc.get("instructions"):
        parts.append("Workspace instructions:\n" + "\n".join(f"- {i}" for i in mc["instructions"]))
    if mc.get("corrections"):
        parts.append("Past CSM corrections for this client:\n" + "\n".join(f"- {c}" for c in mc["corrections"]))
    if mc.get("client"):
        c = mc["client"]
        parts.append(f"Client: {c.get('name')} ({c.get('industry', 'n/a')}). Preferences: {c.get('researchPreferences', '')}")
    return "\n\n".join(parts) or "None"
