"""Interactive terminal demo: type a request, answer the agent's questions, approve the plan and the brief.

Usage (from repo root):  backend\\.venv\\Scripts\\python scripts\\run_cli.py "Data Analyst" "Bangalore"
State is checkpointed (Supabase/SQLite per DATABASE_URL), so a paused run survives a restart:
  backend\\.venv\\Scripts\\python scripts\\run_cli.py --resume <thread_id>
"""

from __future__ import annotations

import argparse
import sys
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from langgraph.types import Command  # noqa: E402

from app.graph.builder import build_graph  # noqa: E402
from app.persistence import get_persistence  # noqa: E402
from app.render.markdown import render_markdown  # noqa: E402
from app.schemas.brief import MarketBrief  # noqa: E402


def ask(prompt: str, default: str = "") -> str:
    val = input(f"{prompt}{f' [{default}]' if default else ''}: ").strip()
    return val or default


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("role", nargs="?")
    ap.add_argument("location", nargs="?")
    ap.add_argument("--resume", help="thread id of a paused run")
    args = ap.parse_args()

    p = get_persistence()
    print(f"persistence: {p.backend} ({p.detail})")
    graph = build_graph(p.checkpointer, p.store)
    tid = args.resume or f"cli-{uuid.uuid4().hex[:8]}"
    cfg = {"configurable": {"thread_id": tid}, "recursion_limit": 100}
    print(f"thread: {tid}")

    def stream(inp):
        for _, chunk in graph.stream(inp, cfg, stream_mode=["custom"]):
            if isinstance(chunk, dict) and chunk.get("message"):
                print(f"  · {chunk.get('node')}: {chunk['message']}")

    if not args.resume:
        role = args.role or ask("Role")
        location = args.location or ask("Location")
        stream({"request": {"role": role, "location": location}})

    while (snap := graph.get_state(cfg)).interrupts:
        payload = snap.interrupts[0].value
        kind = payload["type"]
        print(f"\n=== Agent paused: {kind} ===")
        if kind == "clarification":
            print(payload.get("reasoning", ""))
            answers = {}
            for q in payload["questions"]:
                opts = q.get("options") or []
                print(f"- {q['question']}" + (f"  options: {', '.join(opts)}" if opts else ""))
                answers[q["id"]] = ask("  your answer")
            stream(Command(resume={"answers": answers}))
        elif kind == "plan_approval":
            plan = payload["plan"]
            for k in ("title_variants", "location", "country_code", "max_days_old", "competitors", "sources"):
                print(f"  {k}: {plan.get(k)}")
            choice = ask("approve / edit / cancel", "approve")
            if choice == "edit":
                titles = ask("  title variants (comma separated)", ", ".join(plan["title_variants"]))
                days = int(ask("  max days old", str(plan["max_days_old"])))
                stream(Command(resume={"action": "edit", "plan": {
                    "title_variants": [t.strip() for t in titles.split(",") if t.strip()], "max_days_old": days}}))
            else:
                stream(Command(resume={"action": choice}))
        elif kind == "brief_review":
            print(render_markdown(MarketBrief(**payload["brief"])))
            choice = ask("approve / refine", "approve")
            if choice == "refine":
                stream(Command(resume={"action": "refine", "instruction": ask("  what should change?")}))
            else:
                stream(Command(resume={"action": "approve"}))

    v = graph.get_state(cfg).values
    print(f"\nstatus: {v.get('status')}")
    if v.get("brief"):
        out = ROOT / "samples" / f"{tid}.md"
        out.parent.mkdir(exist_ok=True)
        out.write_text(render_markdown(MarketBrief(**v["brief"])), encoding="utf-8")
        print(f"brief written to {out}")
    p.close()


if __name__ == "__main__":
    main()
