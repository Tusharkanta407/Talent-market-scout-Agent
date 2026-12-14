"""intake: validate the request and overlay long-term memory (client prefs, workspace instructions)."""

from __future__ import annotations

import uuid

from ...memory import store as mem
from ..activity import activity
from ..state import RESET, TalentScoutState
from .common import request_of, store_or_none


def intake(state: TalentScoutState) -> dict:
    req = request_of(state)
    store = store_or_none()
    applied: list[str] = []
    assumptions: list[str] = []

    client = mem.get_client(store, req.client_id) if store else None
    prefs = mem.get_preferences(store, req.client_id) if store and req.client_id else {}
    instructions = mem.active_memory_instructions(store, req.client_id) if store else []
    corrections = mem.recent_corrections(store, req.client_id) if store and req.client_id else []

    location = req.location.strip()
    if not location:
        fallback = (client or {}).get("preferredLocations", [None])[0] or (prefs.get("recent_locations") or [None])[0]
        if fallback:
            location = fallback
            applied.append(f"location '{fallback}' from client preferences")

    currency = (req.currency or "").upper() or None
    if not currency:
        pref_ccy = (client or {}).get("preferredCurrency") or prefs.get("currency")
        if pref_ccy:
            currency = pref_ccy
            applied.append(f"currency {pref_ccy} from client preferences")

    competitors = [c.strip() for c in req.competitors if c.strip()]
    if not competitors:
        known = (client or {}).get("knownCompetitors") or prefs.get("competitors") or []
        if known:
            competitors = list(known)[:3]
            applied.append(f"competitors {', '.join(competitors)} from client profile")

    assumptions.extend(f"Used {a}" for a in applied)
    run_id = state.get("run_id") or f"run-{uuid.uuid4().hex[:10]}"
    msg = f"Request received: {req.role} in {location or '(no location)'}"
    if applied:
        msg += f"; applied memory: {'; '.join(applied)}"
    return {
        "run_id": run_id,
        "status": "running",
        "client_id": req.client_id,
        "client_name": req.client_name or (client or {}).get("name"),
        "role": req.role.strip(),
        "location": location,
        "currency": currency or "",
        "seniority": req.seniority,
        "experience_min": req.experience_min,
        "experience_max": req.experience_max,
        "competitors": competitors,
        "memory_context": {"client": client, "preferences": prefs, "instructions": instructions,
                           "corrections": corrections},
        "preferences_applied": applied,
        "clarify_rounds": 0,
        "clarification_qa": [RESET],
        "assumptions": [RESET, *assumptions],
        "activity": [RESET, activity("intake", msg, tool="LangGraph")],
    }
