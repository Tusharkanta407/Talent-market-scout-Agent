"""Long-term memory on top of a LangGraph BaseStore (Supabase Postgres in production).

Namespaces:
  ("clients",)                     client_id -> profile
  ("preferences", client_id)       "default" -> learned/explicit preferences (currency, locations, competitors)
  ("history", client_id)           run_id    -> brief summary + full brief
  ("corrections", client_id)       id        -> CSM corrections, fed into later brief prompts
  ("memory", "global")             "items"   -> workspace memory instructions from the UI
  ("sessions",)                    thread_id -> lightweight session index for the workspace list
  ("settings",)                    "workspace" -> UI workspace settings
"""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any, Optional

from langgraph.store.base import BaseStore

UNASSIGNED = "_unassigned"


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _all(store: BaseStore, ns: tuple[str, ...], limit: int = 500) -> list[dict[str, Any]]:
    return [{**item.value, "_key": item.key} for item in store.search(ns, limit=limit)]


# ---- clients ----

def list_clients(store: BaseStore) -> list[dict[str, Any]]:
    items = _all(store, ("clients",))
    for it in items:
        it.pop("_key", None)
    return sorted(items, key=lambda c: c.get("name", "").lower())


def get_client(store: BaseStore, client_id: Optional[str]) -> Optional[dict[str, Any]]:
    if not client_id:
        return None
    item = store.get(("clients",), client_id)
    return item.value if item else None


def upsert_client(store: BaseStore, data: dict[str, Any]) -> dict[str, Any]:
    cid = data.get("id") or f"client-{uuid.uuid4().hex[:8]}"
    existing = get_client(store, cid) or {}
    record = {**existing, **data, "id": cid, "updatedAt": now_iso()}
    record.setdefault("createdAt", existing.get("createdAt") or now_iso())
    store.put(("clients",), cid, record)
    return record


def delete_client(store: BaseStore, client_id: str) -> None:
    store.delete(("clients",), client_id)
    for ns in ("preferences", "history", "corrections"):
        for item in store.search((ns, client_id), limit=1000):
            store.delete(item.namespace, item.key)


# ---- preferences ----

def get_preferences(store: BaseStore, client_id: Optional[str]) -> dict[str, Any]:
    item = store.get(("preferences", client_id or UNASSIGNED), "default")
    return item.value if item else {}


def save_preferences(store: BaseStore, client_id: Optional[str], prefs: dict[str, Any]) -> dict[str, Any]:
    record = {**get_preferences(store, client_id), **prefs, "updated_at": now_iso()}
    store.put(("preferences", client_id or UNASSIGNED), "default", record)
    return record


def learn_from_run(store: BaseStore, client_id: Optional[str], *, currency: str, location: str,
                   competitors: list[str], role: str) -> dict[str, Any]:
    prefs = get_preferences(store, client_id)
    locs = [location] + [l for l in prefs.get("recent_locations", []) if l != location]
    roles = [role] + [r for r in prefs.get("recent_roles", []) if r != role]
    comps = list(dict.fromkeys([*prefs.get("competitors", []), *competitors]))
    return save_preferences(store, client_id, {
        "currency": prefs.get("currency_explicit") and prefs.get("currency") or currency,
        "recent_locations": locs[:5],
        "recent_roles": roles[:10],
        "competitors": comps[:15],
    })


# ---- history ----

def save_history(store: BaseStore, client_id: Optional[str], run_id: str, record: dict[str, Any]) -> None:
    store.put(("history", client_id or UNASSIGNED), run_id, {**record, "saved_at": now_iso()})


def list_history(store: BaseStore, client_id: Optional[str], limit: int = 50) -> list[dict[str, Any]]:
    items = _all(store, ("history", client_id or UNASSIGNED), limit=limit)
    return sorted(items, key=lambda r: r.get("saved_at", ""), reverse=True)


# ---- corrections ----

def add_correction(store: BaseStore, client_id: Optional[str], text: str, run_id: str) -> None:
    store.put(("corrections", client_id or UNASSIGNED), uuid.uuid4().hex[:12],
              {"text": text, "run_id": run_id, "created_at": now_iso()})


def recent_corrections(store: BaseStore, client_id: Optional[str], limit: int = 8) -> list[str]:
    items = sorted(_all(store, ("corrections", client_id or UNASSIGNED)), key=lambda r: r.get("created_at", ""),
                   reverse=True)
    return [i["text"] for i in items[:limit]]


# ---- workspace memory items / settings / sessions ----

def get_memory_items(store: BaseStore) -> list[dict[str, Any]]:
    item = store.get(("memory", "global"), "items")
    return (item.value or {}).get("items", []) if item else []


def save_memory_items(store: BaseStore, items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    store.put(("memory", "global"), "items", {"items": items, "updated_at": now_iso()})
    return items


def active_memory_instructions(store: BaseStore, client_id: Optional[str]) -> list[str]:
    out = []
    for m in get_memory_items(store):
        if not m.get("enabled", True):
            continue
        scope = m.get("scope", "Global")
        if scope in ("Global", client_id) or scope == (get_client(store, client_id) or {}).get("name"):
            out.append(m.get("instruction", ""))
    return [o for o in out if o]


def get_settings_record(store: BaseStore) -> dict[str, Any]:
    item = store.get(("settings",), "workspace")
    return item.value if item else {}


def save_settings_record(store: BaseStore, data: dict[str, Any]) -> dict[str, Any]:
    record = {**get_settings_record(store), **data, "updated_at": now_iso()}
    store.put(("settings",), "workspace", record)
    return record


def upsert_session_index(store: BaseStore, thread_id: str, data: dict[str, Any]) -> None:
    item = store.get(("sessions",), thread_id)
    existing = item.value if item else {}
    record = {**existing, **data, "threadId": thread_id, "updatedAt": now_iso()}
    record.setdefault("createdAt", existing.get("createdAt") or now_iso())
    store.put(("sessions",), thread_id, record)


def list_sessions(store: BaseStore, client_id: Optional[str] = None) -> list[dict[str, Any]]:
    items = _all(store, ("sessions",), limit=1000)
    for it in items:
        it.pop("_key", None)
    if client_id:
        items = [i for i in items if i.get("clientId") == client_id]
    return sorted(items, key=lambda r: r.get("updatedAt", ""), reverse=True)


def delete_session_index(store: BaseStore, thread_id: str) -> None:
    store.delete(("sessions",), thread_id)
