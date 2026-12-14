"""Checkpointer (pause/resume) + Store (long-term memory) backends.

Production: Supabase Postgres via PostgresSaver / PostgresStore.
Local / offline: SQLite files under backend/data/.
"""

from __future__ import annotations

import logging
import sqlite3
import threading
from dataclasses import dataclass
from typing import Any, Optional

from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.store.base import BaseStore

from .config import get_settings

log = logging.getLogger(__name__)


@dataclass
class Persistence:
    checkpointer: BaseCheckpointSaver
    store: BaseStore
    backend: str  # "postgres" | "sqlite" | "memory"
    detail: str = ""
    _closer: Any = None

    def close(self) -> None:
        if self._closer:
            try:
                self._closer()
            except Exception:  # pragma: no cover
                log.exception("error closing persistence")


_lock = threading.Lock()
_instance: Optional[Persistence] = None


def _postgres(url: str) -> Persistence:
    from langgraph.checkpoint.postgres import PostgresSaver
    from langgraph.store.postgres import PostgresStore
    from psycopg.rows import dict_row
    from psycopg_pool import ConnectionPool

    # prepare_threshold=None keeps it compatible with Supabase's transaction pooler (port 6543).
    pool = ConnectionPool(
        conninfo=url,
        min_size=1,
        max_size=10,
        kwargs={"autocommit": True, "prepare_threshold": None, "row_factory": dict_row},
        open=True,
        timeout=15,
    )
    saver = PostgresSaver(pool)
    saver.setup()
    store = PostgresStore(pool)
    store.setup()
    host = url.split("@")[-1].split("/")[0]
    return Persistence(saver, store, "postgres", host, pool.close)


def _sqlite() -> Persistence:
    from langgraph.checkpoint.sqlite import SqliteSaver
    from langgraph.store.sqlite import SqliteStore

    data_dir = get_settings().data_dir
    data_dir.mkdir(parents=True, exist_ok=True)
    cp_conn = sqlite3.connect(data_dir / "checkpoints.sqlite", check_same_thread=False)
    st_conn = sqlite3.connect(data_dir / "store.sqlite", check_same_thread=False, isolation_level=None)
    saver = SqliteSaver(cp_conn)
    saver.setup()
    store = SqliteStore(st_conn)
    store.setup()

    def close() -> None:
        cp_conn.close()
        st_conn.close()

    return Persistence(saver, store, "sqlite", str(data_dir), close)


def memory_persistence() -> Persistence:
    from langgraph.checkpoint.memory import InMemorySaver
    from langgraph.store.memory import InMemoryStore

    return Persistence(InMemorySaver(), InMemoryStore(), "memory", "in-process")


def get_persistence() -> Persistence:
    global _instance
    with _lock:
        if _instance is not None:
            return _instance
        url = get_settings().database_url
        if url:
            try:
                _instance = _postgres(url)
                log.info("persistence: postgres (%s)", _instance.detail)
                return _instance
            except Exception as exc:
                log.warning("Postgres unavailable (%s); falling back to SQLite", exc)
        _instance = _sqlite()
        log.info("persistence: sqlite (%s)", _instance.detail)
        return _instance


def set_persistence(p: Optional[Persistence]) -> None:
    """Used by tests to inject in-memory persistence."""
    global _instance
    with _lock:
        _instance = p
