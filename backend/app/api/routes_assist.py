"""Assistant endpoints: intake drafting chat and grounded Q&A / refinement on a brief."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any, Literal, Optional

from fastapi import APIRouter, Body, HTTPException
from pydantic import BaseModel, Field

from .. import llm
from ..graph.prompts import CHAT_SYSTEM, DRAFT_CHAT_SYSTEM
from ..memory import store as mem
from .service import RunBusy, RunNotFound, get_service

router = APIRouter(prefix="/api", tags=["assist"])


def _now_hhmm() -> str:
    return datetime.now(timezone.utc).strftime("%H:%M")


# ---------------- intake drafting chat ----------------

class DraftState(BaseModel):
    roleTitle: str = ""
    experienceBand: str = Field("", description="e.g. '0–2 yrs', '2–5 yrs', '5–8 yrs', '8+ yrs' or ''")
    location: str = ""
    workMode: Literal["Onsite", "Hybrid", "Remote"] = "Hybrid"
    currency: Literal["INR", "USD", "EUR", "GBP", "SGD"] = "INR"
    targetBudgetMin: Optional[float] = Field(None, description="In LPA for INR, thousands for other currencies")
    targetBudgetMax: Optional[float] = None
    prioritySkills: list[str] = Field(default_factory=list)
    competitors: list[str] = Field(default_factory=list)
    csmNotes: str = ""
    readyToRun: bool = False


class DraftReply(BaseModel):
    reply: str
    quickReplies: list[str] = Field(default_factory=list, description="2-3 short follow-up chips")
    draft: DraftState


@router.post("/intake/draft-chat")
def draft_chat(body: dict[str, Any] = Body(...)):
    messages = body.get("messages") or []
    if not messages:
        raise HTTPException(422, "messages array is required")
    svc = get_service()
    client = body.get("client") or mem.get_client(svc.store, body.get("clientId")) or {}
    memories = [m.get("instruction") for m in mem.get_memory_items(svc.store) if m.get("enabled", True)]
    transcript = "\n".join(f"{'CSM' if m.get('role') == 'user' else 'Agent'}: {m.get('content')}" for m in messages[-12:])
    prompt = (
        f"Client: {client.get('name', 'n/a')} ({client.get('industry', 'n/a')})\n"
        f"Client defaults: locations={client.get('preferredLocations', [])}, currency={client.get('preferredCurrency', 'INR')}, "
        f"workMode={client.get('defaultWorkMode', 'Hybrid')}, competitors={client.get('knownCompetitors', [])}\n"
        f"Workspace memory: {memories or 'none'}\nCurrent draft: {json.dumps(body.get('currentDraft'))}\n\n"
        f"Conversation:\n{transcript}"
    )
    try:
        out: DraftReply = llm.structured(DraftReply, temperature=0.2).invoke([("system", DRAFT_CHAT_SYSTEM), ("human", prompt)])
    except Exception as exc:
        raise HTTPException(503, f"Assistant unavailable: {str(exc)[:200]}")
    out.draft.readyToRun = bool(out.draft.roleTitle and out.draft.location)
    return out.model_dump()


# ---------------- brief chat (Q&A or refinement) ----------------

class ChatReply(BaseModel):
    intent: Literal["question", "refine"]
    answer: str = Field(..., description="2-4 sentences grounded in the brief")
    refine_instruction: Optional[str] = Field(None, description="Instruction for the agent if intent is refine")


@router.post("/runs/{thread_id}/chat")
def brief_chat(thread_id: str, body: dict[str, Any] = Body(...)):
    message = (body.get("message") or "").strip()
    if not message:
        raise HTTPException(422, "message is required")
    svc = get_service()
    try:
        session = svc.session(thread_id)
    except RunNotFound:
        raise HTTPException(404, "Run not found")
    brief = session.get("brief")
    user_msg = {"id": f"usr-{datetime.now().timestamp():.0f}", "role": "user", "content": message, "timestamp": _now_hhmm()}

    if not brief:
        reply = {"id": f"msg-{datetime.now().timestamp():.0f}", "role": "assistant", "timestamp": _now_hhmm(),
                 "content": "The brief isn't ready yet. Answer the pending step first and I can discuss the results."}
        svc.append_messages(thread_id, [user_msg, reply])
        return {"reply": reply, "session": svc.session(thread_id)}

    evidence = [e for e in session["evidence"] if e.get("relevant")]
    context = {
        "summary": brief["executiveSummary"], "outlook": brief["outlook"], "outlookReason": brief["outlookSummary"],
        "median": brief["medianPayFormatted"], "p25": brief["p25PayFormatted"], "p75": brief["p75PayFormatted"],
        "salaryDisclosed": brief["salaryDisclosed"], "postings": brief["totalPostings"],
        "insights": [f"[{i['confidence']}] {i['text']} ({i['postingCount']}/{i['baseCount']})" for i in brief["insights"]],
        "topSkills": [f"{s['skill']} {s['percentage']}%" for s in brief["topSkills"]],
        "employers": [f"{c['company']} ({c['activePostings']})" for c in brief["competitorDemand"]],
        "recommendations": brief["recommendations"],
        "sampleEvidence": [f"{e['title']} @ {e['company']} | {e['salaryDisplay']} | {', '.join(e['skills'][:5])}"
                           for e in evidence[:25]],
    }
    history = "\n".join(f"{m['role']}: {m['content']}" for m in (session.get("messages") or [])[-6:])
    try:
        out: ChatReply = llm.structured(ChatReply, temperature=0.1).invoke([
            ("system", CHAT_SYSTEM),
            ("human", f"Brief data:\n{json.dumps(context, ensure_ascii=False)}\n\nRecent chat:\n{history}\n\nCSM: {message}"),
        ])
    except Exception as exc:
        raise HTTPException(503, f"Assistant unavailable: {str(exc)[:200]}")

    refine_started = False
    content = out.answer
    pending = (session.get("pendingInterrupt") or {}).get("type")
    if out.intent == "refine":
        instruction = out.refine_instruction or message
        if pending == "brief_review":
            try:
                svc.resume(thread_id, {"action": "refine", "instruction": instruction})
                refine_started = True
                content += "\n\nI've updated the search plan for this refinement. Review and approve it to re-run the research."
            except RunBusy:
                content += "\n\nThe agent is busy right now; try again in a moment."
        else:
            content += ("\n\nThis brief is already finalised. Start a new research run to apply that change."
                        if session["status"] == "completed" else "")
    reply = {"id": f"msg-{datetime.now().timestamp():.0f}", "role": "assistant", "content": content,
             "timestamp": _now_hhmm(), "refinementApplied": instruction if refine_started else None}
    svc.append_messages(thread_id, [user_msg, reply])
    return {"reply": reply, "intent": out.intent, "refineStarted": refine_started, "session": svc.session(thread_id)}
