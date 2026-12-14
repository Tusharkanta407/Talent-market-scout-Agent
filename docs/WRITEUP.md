# Talent Market Scout — One-Page Write-Up

**Repo:** [Talent-market-scout-Agent](https://github.com/Tusharkanta407/Talent-market-scout-Agent) · **API:** Railway · **UI:** Vercel

## Architecture

The agent is a LangGraph `StateGraph` over a typed `TalentScoutState`. Nodes own one job each; routing and pauses live in the graph, not in the UI.

**Flow:** `intake` → `assess_clarity` → (`clarify` | skip) → `draft_plan` → `approve_plan` → `fetch_postings` → `assess_coverage` → (broaden ≤2 ×) → parallel `analyse_batch` via `Send` → `merge_analysis` → `draft_brief` → `review_brief` → `persist_run`.

**Why this shape:** Intake and clarity are separate so a clear request never pays a clarify tax. Fetch and coverage are separate so broadening is an explicit edge with a hard cap. Analysis is fanned out with `Send` so large posting sets stay bounded per LLM call. Salary/demand/outlook math is deterministic Python; the LLM drafts narrative and skill extraction with keyword fallback—so counts and pay bands stay auditable.

**Stack:** FastAPI + SSE for runs/resume; Adzuna / JSearch / SerpApi as LangChain `@tool`s with normalize + cross-source dedupe; Postgres checkpointer + Store (Supabase) for thread resume and client memory; React workspace UI that only renders interrupts and evidence.

**State (groups):** identity (`thread_id`, `client_id`); intake fields; clarity + Q&A; approved search plan; postings + coverage/broaden history; batch analyses → merged stats; brief JSON + markdown; review corrections; run notes (sources, warnings, models).

## Human-in-the-loop

Three `interrupt()` checkpoints; resume is always `Command(resume=…)` on the **same** `thread_id` via the checkpointer.

| Pause | When | Resume payload |
| --- | --- | --- |
| **Clarify** | Ambiguous/underspecified intake | Answers to 1–3 questions |
| **Plan approval** | After plan draft | Approve, cancel, or edited plan fields |
| **Brief review** | After structured brief | Approve, corrections, or refine instruction (loops back) |

Clear requests skip clarify on a conditional edge. The UI shows HITL cards and live activity; chat can refine post-brief but does not replace graph interrupts.

## Failure modes

- **Thin markets / API gaps:** One source down or sparse local postings → low N, Low confidence, broaden retries; we never invent salaries or posting counts.
- **Salary disclosure bias:** Many ads omit pay → bands widen and salary confidence drops; disclosed-only medians can misrepresent the full market.
- **Title/location ambiguity:** “Engineer, Texas” without stack/city → wrong corpus unless clarify/plan edits catch it; over-broad queries inflate competitor noise.
- **LLM outages:** Primary → fallback model; skill extraction falls back to keywords; brief still ships with heuristic draft + warnings in run notes.
- **Ops:** Direct Supabase host can fail on IPv6 from some hosts (use pooler); ephemeral SQLite on Railway is not durable across deploys.

## What's next

Deeper competitor title mapping and role taxonomies; stronger evidence ranking (recency × relevance); multi-market compare in one brief; CSM-shared templates and scheduled re-runs; eval harness on frozen posting fixtures for regression of confidence/outlook thresholds; optional IPv4-stable managed Postgres beside the API.
