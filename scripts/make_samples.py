"""Run the real agent end-to-end on two scenarios and write samples/ (brief JSON + Markdown + transcript).

Usage (from repo root):  backend\\.venv\\Scripts\\python scripts\\make_samples.py [clear|ambiguous ...]
Interrupts are answered by a scripted "CSM" so the run is reproducible; the transcript records every pause.
"""

from __future__ import annotations

import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from langgraph.types import Command  # noqa: E402

from app.graph.builder import build_graph  # noqa: E402
from app.persistence import memory_persistence  # noqa: E402
from app.render.markdown import render_markdown  # noqa: E402
from app.schemas.brief import MarketBrief  # noqa: E402

SCENARIOS = {
    "clear": {
        "request": {"role": "Data Analyst", "location": "Bangalore", "experience_min": 2, "experience_max": 5,
                    "competitors": ["Swiggy"], "client_name": "Demo Client (India)"},
        "answers": {},
    },
    "ambiguous": {
        "request": {"role": "Engineer", "location": "Texas", "client_name": "Demo Client (US)"},
        # Scripted CSM: answers whichever clarifying questions the agent asks, by field.
        "answers": {"role": "Software Engineer", "location": "Austin", "seniority": "Mid-level (3-5 years)",
                    "experience": "3-5 years", "_default": "Software Engineer, mid-level, Austin"},
    },
}


def answer_questions(questions: list[dict], scripted: dict) -> dict:
    out = {}
    for q in questions:
        field = (q.get("field") or "").lower()
        text = q.get("question", "").lower()
        pick = next((v for k, v in scripted.items() if k != "_default" and (k == field or k in text)), None)
        out[q["id"]] = pick or scripted.get("_default", "")
    return out


def run(name: str) -> None:
    sc = SCENARIOS[name]
    p = memory_persistence()
    graph = build_graph(p.checkpointer, p.store)
    cfg = {"configurable": {"thread_id": f"sample-{name}"}, "recursion_limit": 100}
    t0 = time.time()
    lines = [f"# Transcript: {name}", "", f"Request: `{json.dumps(sc['request'])}`", ""]

    def stream(inp):
        for mode, chunk in graph.stream(inp, cfg, stream_mode=["custom"]):
            if isinstance(chunk, dict) and chunk.get("message"):
                msg = f"[{time.time() - t0:6.1f}s] {chunk.get('node')}: {chunk['message']}"
                print(msg)
                lines.append(f"- `{time.time() - t0:5.1f}s` **{chunk.get('node')}** {chunk['message']}")

    stream({"request": sc["request"]})
    while True:
        snap = graph.get_state(cfg)
        if not snap.interrupts:
            break
        payload = snap.interrupts[0].value
        kind = payload.get("type")
        lines += ["", f"## PAUSE: {kind}", ""]
        if kind == "clarification":
            for q in payload["questions"]:
                lines.append(f"- Agent asks: {q['question']} (options: {', '.join(q.get('options') or []) or 'free text'})")
            resume = {"answers": answer_questions(payload["questions"], sc["answers"])}
            lines.append(f"- CSM answers: `{json.dumps(resume['answers'])}`")
        elif kind == "plan_approval":
            plan = payload["plan"]
            lines.append(f"- Proposed titles: {plan['title_variants']}; location: {plan['location']}; "
                         f"window: {plan['max_days_old']} days; competitors: {plan['competitors']}")
            resume = {"action": "approve"}
            lines.append("- CSM: approve")
        elif kind == "brief_review":
            resume = {"action": "approve"}
            lines.append("- CSM: approve brief")
        else:
            raise RuntimeError(f"unknown interrupt {kind}")
        lines.append("")
        stream(Command(resume=resume))

    v = graph.get_state(cfg).values
    if not v.get("brief"):
        raise RuntimeError(f"run ended without a brief: status={v.get('status')} error={v.get('error')}")
    brief = MarketBrief(**v["brief"])
    out = ROOT / "samples" / name
    out.mkdir(parents=True, exist_ok=True)
    (out / "brief.json").write_text(brief.model_dump_json(indent=2), encoding="utf-8")
    (out / "brief.md").write_text(render_markdown(brief), encoding="utf-8")
    excluded = set((v.get("analysis") or {}).get("excluded_ids") or [])
    evidence = [{"job_id": p["job_id"], "title": p["title"], "company": p.get("company"), "location": p.get("location"),
                 "sources": p.get("sources"), "posted_at": p.get("posted_at"), "url": p.get("url"),
                 "salary_text": p.get("salary_text"), "relevant": p["job_id"] not in excluded}
                for p in v.get("postings", [])]
    (out / "evidence.json").write_text(json.dumps(evidence, indent=2, ensure_ascii=False), encoding="utf-8")
    lines += ["", f"Finished in {time.time() - t0:.0f}s with status `{v.get('status')}`."]
    (out / "transcript.md").write_text("\n".join(lines), encoding="utf-8")
    p.close()
    print(f"wrote {out}")


if __name__ == "__main__":
    for n in sys.argv[1:] or list(SCENARIOS):
        run(n)
