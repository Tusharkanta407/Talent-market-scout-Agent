"""FastAPI app: `uvicorn app.api.main:app --reload --port 8000` (run from backend/)."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse

from .. import llm
from ..config import get_settings
from ..sources.registry import source_status
from . import routes_assist, routes_runs, routes_workspace
from .service import get_service

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")


@asynccontextmanager
async def lifespan(app: FastAPI):
    svc = get_service()  # build graph + connect persistence at startup, not on first request
    yield
    svc.p.close()


app = FastAPI(title="Talent Market Scout API", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=list(get_settings().cors_origins),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(routes_runs.router)
app.include_router(routes_workspace.router)
app.include_router(routes_assist.router)


@app.get("/api/health")
def health():
    s = get_settings()
    svc = get_service()
    breakers = source_status()
    return {
        "ok": True,
        "service": "talentscout-api",
        "persistence": {"backend": svc.p.backend, "detail": svc.p.detail},
        "llm": {"configured": bool(s.openrouter_api_key), "models": llm.models_in_use()},
        "sources": {name: {"configured": ok, "status": breakers.get(name, "ok")}
                    for name, ok in s.sources_configured.items()},
    }


@app.get("/api/graph", response_class=PlainTextResponse)
def graph_mermaid():
    """Mermaid diagram of the agent graph (for the demo / README)."""
    return get_service().graph.get_graph().draw_mermaid()
