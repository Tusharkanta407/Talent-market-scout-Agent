"""Research runs: start, resume (HITL), stream, retry, state, evidence, exports."""

from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, Body, HTTPException, Query
from fastapi.responses import PlainTextResponse, StreamingResponse

from ..memory import store as mem
from . import frontend_adapter as fa
from .service import RunBusy, RunNotFound, get_service

router = APIRouter(prefix="/api/runs", tags=["runs"])

SSE_HEADERS = {"Cache-Control": "no-cache", "X-Accel-Buffering": "no"}


def _request(body: dict[str, Any]):
    svc = get_service()
    client = mem.get_client(svc.store, body.get("clientId") or body.get("client_id"))
    try:
        return fa.request_from_ui(body, client, mem.get_settings_record(svc.store))
    except Exception as exc:
        raise HTTPException(422, f"Invalid research request: {exc}")


def _guard(fn, *args):
    try:
        return fn(*args)
    except RunNotFound:
        raise HTTPException(404, "Run not found")
    except RunBusy:
        raise HTTPException(409, "This run is already executing; wait for it to pause or finish")
    except ValueError as exc:
        raise HTTPException(409, str(exc))


@router.post("")
def start_run(body: dict[str, Any] = Body(...)):
    """Start a run. Blocks until the first pause (clarification / plan approval) or completion."""
    return _guard(get_service().start, _request(body))


@router.post("/stream")
def start_run_stream(body: dict[str, Any] = Body(...)):
    """Same as POST /api/runs but streams activity events (SSE) and ends with a `session` event."""
    gen = _guard(get_service().start_stream, _request(body))
    return StreamingResponse(gen, media_type="text/event-stream", headers=SSE_HEADERS)


@router.get("")
def list_runs(client_id: Optional[str] = Query(None, alias="clientId")):
    return mem.list_sessions(get_service().store, client_id)


@router.get("/{thread_id}")
def get_run(thread_id: str):
    return _guard(get_service().session, thread_id)


@router.post("/{thread_id}/resume")
def resume_run(thread_id: str, payload: Any = Body(...)):
    """Resume a paused run with Command(resume=payload).

    clarification: {"answers": {"q1": "...", "q2": "..."}}
    plan_approval: {"action": "approve"} | {"action": "edit", "plan": {...fields}} | {"action": "cancel"}
    brief_review:  {"action": "approve"} | {"action": "edit", "corrections": {...}} | {"action": "refine", "instruction": "..."}
    """
    return _guard(get_service().resume, thread_id, payload)


@router.post("/{thread_id}/resume/stream")
def resume_run_stream(thread_id: str, payload: Any = Body(...)):
    gen = _guard(get_service().resume_stream, thread_id, payload)
    return StreamingResponse(gen, media_type="text/event-stream", headers=SSE_HEADERS)


@router.post("/{thread_id}/retry")
def retry_run(thread_id: str):
    return _guard(get_service().retry, thread_id)


@router.delete("/{thread_id}")
def delete_run(thread_id: str):
    svc = get_service()
    mem.delete_session_index(svc.store, thread_id)
    try:
        svc.p.checkpointer.delete_thread(thread_id)
    except Exception:
        pass
    return {"ok": True}


@router.get("/{thread_id}/postings")
def run_postings(thread_id: str, ids: Optional[str] = None, relevant_only: bool = Query(False, alias="relevantOnly")):
    """Evidence explorer. `ids` filters to the postings behind one insight."""
    session = _guard(get_service().session, thread_id)
    evidence = session["evidence"]
    if ids:
        wanted = set(ids.split(","))
        evidence = [e for e in evidence if e["id"] in wanted]
    if relevant_only:
        evidence = [e for e in evidence if e.get("relevant")]
    return evidence


@router.get("/{thread_id}/brief.json")
def brief_json(thread_id: str):
    svc = get_service()
    values = svc.graph.get_state(svc.cfg(thread_id)).values
    if not values.get("brief"):
        raise HTTPException(404, "Brief not generated yet")
    return values["brief"]


@router.get("/{thread_id}/brief.md", response_class=PlainTextResponse)
def brief_md(thread_id: str):
    svc = get_service()
    values = svc.graph.get_state(svc.cfg(thread_id)).values
    if not values.get("brief_markdown"):
        raise HTTPException(404, "Brief not generated yet")
    return PlainTextResponse(values["brief_markdown"], media_type="text/markdown; charset=utf-8")
