"""Client workspace: clients, preferences, history, workspace memory, settings."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Body, HTTPException

from ..memory import store as mem
from .service import get_service

router = APIRouter(prefix="/api", tags=["workspace"])

DEFAULT_SETTINGS = {
    "userName": "CSM",
    "userRole": "Customer Success Manager",
    "userEmail": "",
    "defaultCurrency": "INR",
    "defaultWorkMode": "Hybrid",
    "requirePlanApproval": True,
    "autoDeduplicate": True,
    "theme": "dark",
}


def _store():
    return get_service().store


@router.get("/workspace")
def workspace():
    """Everything the UI needs on load."""
    s = _store()
    settings = {**DEFAULT_SETTINGS, **mem.get_settings_record(s), "memories": mem.get_memory_items(s)}
    settings.pop("updated_at", None)
    return {"clients": mem.list_clients(s), "sessions": mem.list_sessions(s), "settings": settings}


# ---- clients ----

@router.get("/clients")
def list_clients():
    return mem.list_clients(_store())


@router.post("/clients")
def create_client(body: dict[str, Any] = Body(...)):
    if not (body.get("name") or "").strip():
        raise HTTPException(422, "name is required")
    body.pop("id", None)
    return mem.upsert_client(_store(), body)


@router.put("/clients/{client_id}")
def update_client(client_id: str, body: dict[str, Any] = Body(...)):
    if not mem.get_client(_store(), client_id):
        raise HTTPException(404, "Client not found")
    return mem.upsert_client(_store(), {**body, "id": client_id})


@router.delete("/clients/{client_id}")
def delete_client(client_id: str):
    mem.delete_client(_store(), client_id)
    return {"ok": True}


@router.get("/clients/{client_id}/preferences")
def get_preferences(client_id: str):
    return mem.get_preferences(_store(), client_id)


@router.put("/clients/{client_id}/preferences")
def put_preferences(client_id: str, body: dict[str, Any] = Body(...)):
    if "currency" in body:
        body["currency_explicit"] = True
    return mem.save_preferences(_store(), client_id, body)


@router.get("/clients/{client_id}/history")
def client_history(client_id: str):
    items = mem.list_history(_store(), client_id)
    return [{k: v for k, v in i.items() if k not in ("brief", "markdown", "_key")} for i in items]


@router.get("/clients/{client_id}/history/{run_id}")
def client_history_item(client_id: str, run_id: str):
    item = _store().get(("history", client_id), run_id)
    if not item:
        raise HTTPException(404, "Not found")
    return item.value


@router.get("/clients/{client_id}/corrections")
def client_corrections(client_id: str):
    return mem.recent_corrections(_store(), client_id, limit=50)


# ---- workspace memory + settings ----

@router.get("/memory")
def get_memory():
    return mem.get_memory_items(_store())


@router.put("/memory")
def put_memory(items: list[dict[str, Any]] = Body(...)):
    return mem.save_memory_items(_store(), items)


@router.get("/settings")
def get_settings():
    return {**DEFAULT_SETTINGS, **mem.get_settings_record(_store()), "memories": mem.get_memory_items(_store())}


@router.put("/settings")
def put_settings(body: dict[str, Any] = Body(...)):
    memories = body.pop("memories", None)
    if memories is not None:
        mem.save_memory_items(_store(), memories)
    record = mem.save_settings_record(_store(), body)
    return {**DEFAULT_SETTINGS, **record, "memories": mem.get_memory_items(_store())}
