"""Activity log entries: stored in state and pushed live through LangGraph's custom stream."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any, Optional

from langgraph.config import get_stream_writer


def activity(
    node: str,
    message: str,
    *,
    tool: Optional[str] = None,
    status: str = "completed",
    detail: Optional[str] = None,
    data: Optional[dict[str, Any]] = None,
) -> dict[str, Any]:
    entry = {
        "id": uuid.uuid4().hex[:10],
        "ts": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "node": node,
        "tool": tool,
        "status": status,  # completed | running | awaiting_input | failed | info
        "message": message,
        "detail": detail,
        "data": data or {},
    }
    try:
        get_stream_writer()({"type": "activity", **entry})
    except Exception:
        pass  # outside a streaming graph run (tests, direct calls)
    return entry
