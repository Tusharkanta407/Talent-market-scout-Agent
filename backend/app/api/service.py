"""Runs the graph for the API: start, resume, retry, stream; maps checkpoints to session DTOs."""

from __future__ import annotations

import json
import logging
import queue
import threading
import uuid
from typing import Any, Iterator, Optional

from langgraph.types import Command

from ..graph.builder import build_graph
from ..memory import store as mem
from ..persistence import Persistence, get_persistence
from ..schemas.intake import HiringRequest
from . import frontend_adapter as fa

log = logging.getLogger("talentscout.service")


class RunBusy(Exception):
    pass


class RunNotFound(Exception):
    pass


class RunService:
    def __init__(self, persistence: Optional[Persistence] = None):
        self.p = persistence or get_persistence()
        self.graph = build_graph(self.p.checkpointer, self.p.store)
        self.store = self.p.store
        self._locks: dict[str, threading.Lock] = {}
        self._locks_guard = threading.Lock()
        self._errors: dict[str, str] = {}
        self._running: set[str] = set()

    # ---------- helpers ----------
    @staticmethod
    def cfg(thread_id: str) -> dict[str, Any]:
        return {"configurable": {"thread_id": thread_id}, "recursion_limit": 100}

    def _lock(self, thread_id: str) -> threading.Lock:
        with self._locks_guard:
            return self._locks.setdefault(thread_id, threading.Lock())

    def exists(self, thread_id: str) -> bool:
        return bool(self.graph.get_state(self.cfg(thread_id)).values)

    def session(self, thread_id: str) -> dict[str, Any]:
        snap = self.graph.get_state(self.cfg(thread_id))
        if not snap.values:
            raise RunNotFound(thread_id)
        values = snap.values
        interrupts = [i.value for i in (snap.interrupts or [])]
        error = self._errors.get(thread_id)
        if thread_id in self._running:
            status = "running"
        elif interrupts:
            status = "awaiting_input"
        elif values.get("status") in ("completed", "cancelled"):
            status = values["status"]
        elif error:
            status = "failed"
        elif snap.next:
            status = "failed"
            error = error or "Run stopped before finishing. Use retry to continue from the last checkpoint."
        else:
            status = values.get("status") or "completed"
        item = self.store.get(("sessions",), thread_id)
        index = item.value if item else {}
        return fa.session_dto(thread_id, values, interrupts, status, error, index)

    def _sync_index(self, thread_id: str) -> dict[str, Any]:
        dto = self.session(thread_id)
        mem.upsert_session_index(self.store, thread_id, fa.session_index_entry(dto))
        dto["updatedAt"] = (self.store.get(("sessions",), thread_id).value or {}).get("updatedAt")
        return dto

    # ---------- execution ----------
    def _execute(self, thread_id: str, payload: Any, sink: Optional[queue.Queue]) -> None:
        lock = self._lock(thread_id)
        if not lock.acquire(blocking=False):
            raise RunBusy(thread_id)
        self._running.add(thread_id)
        self._errors.pop(thread_id, None)
        try:
            for mode, chunk in self.graph.stream(payload, self.cfg(thread_id), stream_mode=["custom", "updates"]):
                if sink is None:
                    continue
                if mode == "custom" and isinstance(chunk, dict):
                    sink.put(("activity", chunk))
                elif mode == "updates" and isinstance(chunk, dict):
                    for node in chunk:
                        if node != "__interrupt__":
                            sink.put(("node", {"node": node}))
        except Exception as exc:
            log.exception("run %s failed", thread_id)
            self._errors[thread_id] = f"{type(exc).__name__}: {str(exc)[:300]}"
            if sink is not None:
                sink.put(("error", {"message": self._errors[thread_id]}))
        finally:
            self._running.discard(thread_id)
            lock.release()

    def _run_blocking(self, thread_id: str, payload: Any) -> dict[str, Any]:
        self._execute(thread_id, payload, None)
        return self._sync_index(thread_id)

    def _run_streaming(self, thread_id: str, payload: Any) -> Iterator[str]:
        if self._lock(thread_id).locked():
            raise RunBusy(thread_id)
        sink: queue.Queue = queue.Queue()

        def worker() -> None:
            try:
                self._execute(thread_id, payload, sink)
            except RunBusy:
                sink.put(("error", {"message": "This run is already executing."}))
            try:
                sink.put(("session", self._sync_index(thread_id)))
            except Exception as exc:  # pragma: no cover
                sink.put(("error", {"message": str(exc)}))
            sink.put(None)

        # The run continues in the background even if the client disconnects; GET /runs/{id} shows the result.
        threading.Thread(target=worker, daemon=True, name=f"run-{thread_id}").start()
        yield sse("started", {"threadId": thread_id})
        while True:
            try:
                item = sink.get(timeout=15)
            except queue.Empty:
                yield ": keep-alive\n\n"
                continue
            if item is None:
                break
            yield sse(*item)

    # ---------- public ----------
    def new_thread(self, req: HiringRequest) -> tuple[str, dict[str, Any]]:
        thread_id = f"th-{uuid.uuid4().hex[:12]}"
        mem.upsert_session_index(self.store, thread_id, {
            "id": thread_id, "clientId": req.client_id, "clientName": req.client_name, "roleTitle": req.role,
            "location": req.location, "status": "running", "requirements": req.ui, "messages": [],
        })
        return thread_id, {"request": req.model_dump(), "thread_id": thread_id}

    def start(self, req: HiringRequest) -> dict[str, Any]:
        tid, inp = self.new_thread(req)
        return self._run_blocking(tid, inp)

    def start_stream(self, req: HiringRequest) -> Iterator[str]:
        tid, inp = self.new_thread(req)
        return self._run_streaming(tid, inp)

    def _check_resumable(self, thread_id: str) -> None:
        snap = self.graph.get_state(self.cfg(thread_id))
        if not snap.values:
            raise RunNotFound(thread_id)
        if not snap.interrupts:
            raise ValueError("Run is not waiting for input")

    def resume(self, thread_id: str, payload: Any) -> dict[str, Any]:
        self._check_resumable(thread_id)
        return self._run_blocking(thread_id, Command(resume=payload))

    def resume_stream(self, thread_id: str, payload: Any) -> Iterator[str]:
        self._check_resumable(thread_id)
        return self._run_streaming(thread_id, Command(resume=payload))

    def retry(self, thread_id: str) -> dict[str, Any]:
        """Continue from the last checkpoint after a crash (e.g. API outage mid-run)."""
        snap = self.graph.get_state(self.cfg(thread_id))
        if not snap.values:
            raise RunNotFound(thread_id)
        if snap.interrupts or not snap.next:
            return self.session(thread_id)
        return self._run_blocking(thread_id, None)

    def append_messages(self, thread_id: str, messages: list[dict[str, Any]]) -> None:
        item = self.store.get(("sessions",), thread_id)
        existing = (item.value or {}).get("messages", []) if item else []
        mem.upsert_session_index(self.store, thread_id, {"messages": [*existing, *messages][-100:]})


def sse(event: str, data: Any) -> str:
    return f"event: {event}\ndata: {json.dumps(data, default=str)}\n\n"


_service: Optional[RunService] = None
_service_lock = threading.Lock()


def get_service() -> RunService:
    global _service
    with _service_lock:
        if _service is None:
            _service = RunService()
        return _service


def set_service(svc: Optional[RunService]) -> None:
    global _service
    with _service_lock:
        _service = svc
