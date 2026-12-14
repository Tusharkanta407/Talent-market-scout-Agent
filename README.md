# Talent Market Scout

An agent that turns a Customer Success Manager's hiring request ("SDE-1 Backend Engineer, Bangalore, ₹10–14 LPA, compare with Uber") into an evidence-backed talent market brief: demand, advertised pay, in-demand skills, competitor activity and a hiring outlook, each number traceable to the job postings behind it.

The agent is a LangGraph state machine with three human-in-the-loop pauses (clarify, approve plan, review brief). It pulls live postings from Adzuna, JSearch and Google Jobs (SerpApi), deduplicates them across sources, analyses them in parallel batches, and remembers each client's preferences and past corrections in Supabase Postgres.

```
backend/       FastAPI + LangGraph agent (Python 3.12)
talentscout/   React 19 + Vite workspace UI, Express server proxying /api to the backend
scripts/       CLI demo and sample generator
samples/       Two real runs (clear request, ambiguous request) with brief, transcript and evidence
docs/          One-page write-up (Architecture, HITL, failures, what's next)
DESIGN.md      Product and graph design notes
```

## Page Write-Up Link

Assignment one-pager (Architecture · Human-in-the-loop · Failure modes · What's next):

- **PDF:** [docs/writeup.pdf](./docs/writeup.pdf) — after push:
  `https://github.com/Tusharkanta407/Talent-market-scout-Agent/blob/main/docs/writeup.pdf`
- **Hosted page:** [docs/writeup.html](./docs/writeup.html) — raw/GitHub Pages style link after push:
  `https://htmlpreview.github.io/?https://github.com/Tusharkanta407/Talent-market-scout-Agent/blob/main/docs/writeup.html`
- **Markdown source:** [docs/WRITEUP.md](./docs/WRITEUP.md)

Regenerate the PDF: `node scripts/make_writeup_pdf.mjs`

## Quick start

Prerequisites: Python 3.12, Node 20+, an OpenRouter key, and at least one job source key.

```powershell
# 1. Secrets: copy and fill in. Never commit .env.
copy .env.example .env

# 2. Backend
cd backend
python -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt
.\.venv\Scripts\python -m uvicorn app.api.main:app --port 8000

# 3. Frontend (second terminal)
cd talentscout
npm install --legacy-peer-deps
npm run dev            # http://localhost:3000, proxies /api to BACKEND_URL (default http://localhost:8000)
```

Check `http://localhost:8000/api/health` to see which LLM models, sources and database are active.

### Environment variables (`.env`)

| Variable | Purpose |
| --- | --- |
| `OPENROUTER_API_KEY` | LLM access through OpenRouter |
| `LLM_MODEL`, `LLM_FALLBACK_MODEL` | Primary and fallback models (default `openai/gpt-4o-mini`, `anthropic/claude-haiku-4.5`) |
| `ADZUNA_APP_ID`, `ADZUNA_APP_KEY` | Adzuna job search |
| `JSEARCH_RAPIDAPI_KEY` | JSearch on RapidAPI (requires a subscription to the JSearch API) |
| `SERPAPI_API_KEY` | Google Jobs through SerpApi |
| `DATABASE_URL` | Supabase/Postgres connection string. Empty means local SQLite under `backend/data/` |
| `CORS_ORIGINS` | Allowed frontend origins |

Any subset of sources works. A missing or failing source is skipped and reported in the brief's run notes.

### CLI and samples

```powershell
cd backend
.\.venv\Scripts\python ..\scripts\run_cli.py "Data Analyst" "Bangalore"
.\.venv\Scripts\python ..\scripts\run_cli.py --resume <thread_id>   # continue a paused run
.\.venv\Scripts\python ..\scripts\make_samples.py                   # regenerate samples/
```

The CLI stops at each pause and asks you on the terminal, exactly like the UI.

### Tests

```powershell
cd backend;      .\.venv\Scripts\python -m pytest -q        # 20 offline tests (fake LLM, fake sources)
cd talentscout;  npx tsx --test src/lib/researchLogic.test.ts
cd talentscout;  npm run lint                              # tsc --noEmit
```

The graph tests cover: pausing and resuming on the same thread, skipping clarification for clear requests, broadening at most twice, a failing source not crashing the run, more than 200 postings fanning out into batches, an LLM outage still producing a brief, refine looping back to plan approval, and vague answers not looping forever.

### Docker (backend)

```powershell
docker build -f backend/Dockerfile -t talentscout-api .
docker run --env-file .env -p 8000:8000 talentscout-api
```

### Deploy (Railway + Vercel)

- **Backend (Railway):** root `railway.toml` builds `backend/Dockerfile`. Set the same env vars as `.env`. Public port **8000**. Prefer a Supabase **pooler** `DATABASE_URL` (IPv4).
- **Frontend (Vercel):** import the repo, set **Root Directory** to `talentscout`, and add:

```text
VITE_API_BASE_URL=https://YOUR-RAILWAY-SERVICE.up.railway.app
```

  Then on Railway set `CORS_ORIGINS` to your Vercel URL (and `http://localhost:3000` if you still develop locally). Leave `VITE_API_BASE_URL` empty for local `npm run dev` so `/api` stays proxied by `server.ts`.

## How the agent works

```mermaid
graph TD;
  START([start]) --> intake
  intake --> assess_clarity
  assess_clarity -. vague .-> clarify
  clarify -- "pause 1: CSM answers" --> assess_clarity
  assess_clarity -. clear .-> draft_plan
  draft_plan --> approve_plan
  approve_plan -. "pause 2: approve / edit" .-> fetch_postings
  approve_plan -. cancel .-> END([end])
  fetch_postings --> assess_coverage
  assess_coverage -. "too few (max 2x)" .-> broaden_plan
  broaden_plan --> fetch_postings
  assess_coverage -. "Send per batch of 25" .-> analyse_batch
  analyse_batch --> merge_analysis
  merge_analysis --> generate_brief
  generate_brief --> review_brief
  review_brief -. "pause 3: refine" .-> prepare_refine
  prepare_refine --> approve_plan
  review_brief -. approve / correct .-> persist_run
  persist_run --> END
```

| Node | What it does |
| --- | --- |
| `intake` | Normalises the request and loads client memory (preferred locations, competitors, past corrections, global rules). |
| `assess_clarity` / `clarify` | LLM checks for missing essentials (role, location, seniority). If vague, `interrupt()` asks up to 3 multiple-choice questions; at most 2 rounds, then it proceeds with stated assumptions. |
| `draft_plan` / `approve_plan` | Builds title variants, per-source queries, a date window and competitor searches. The CSM approves, edits or cancels (`interrupt()`; can be turned off in settings). |
| `fetch_postings` | The LLM calls `search_jobs` and `search_competitor_jobs` tools; calls in one turn run in parallel. Results are cached for 24h and deduplicated across sources by normalised company + title + city. If the LLM cannot call tools, a deterministic fetch runs every planned query instead. |
| `assess_coverage` / `broaden_plan` | Under 25 relevant postings: widen the date window, drop to the metro region, add looser titles. Bounded to 2 broadenings, then it continues with a low-coverage warning. |
| `analyse_batch` (×N) | `Send` fan-out, 25 postings per batch with `RetryPolicy`. The LLM extracts skills, experience and a relevance verdict per posting; a regex extractor takes over if the LLM fails. |
| `merge_analysis` | Pure Python: relevance filter, salary normalisation, skill counts, demand, recency, source mix, confidence, outlook. |
| `generate_brief` / `review_brief` | The LLM phrases the computed facts (it never produces numbers). The CSM approves, corrects a detail (title, salary band, note), or asks for a change, which loops back to plan approval with the instruction applied. |
| `persist_run` | Saves the brief to research history and corrections to client memory, so the next run for that client starts from them. |

Activity events stream to the UI from inside each node through LangGraph's custom stream writer, so the CSM watches each tool call and batch live.

### Where numbers come from

All figures are computed deterministically in `backend/app/analysis/`. The LLM only writes the sentences around them, and every insight carries the posting IDs that support it (the "N of M" links in the UI open exactly those postings).

- **Salary:** only employer-disclosed pay. Ranges and single values are parsed from text and structured fields, annualised (hourly × 2080, monthly × 12), converted to the request currency, and rejected if implausible. Adzuna's *predicted* salaries are discarded. Median and P25–P75 are reported with the disclosure count.
- **Skills:** canonicalised through an alias table (`js` → JavaScript, `.net core` → .NET) and counted once per posting.
- **Relevance:** the LLM judges job function only. A posting whose title contains the exact role phrase is always relevant. Seniority is filtered in code: a posting is excluded if its minimum experience is at least 4 years above the requested maximum, or if it is an internship and the request starts at 2+ years.

### Confidence thresholds

| Metric | High | Medium | Low |
| --- | --- | --- | --- |
| Demand volume | ≥ 50 relevant postings | ≥ 20 | fewer |
| Skill share | N ≥ 50 and share ≥ 30% | N ≥ 20 and share ≥ 20% | otherwise |
| Salary | ≥ 30 disclosed and ≥ 25% disclosure | ≥ 10 disclosed | fewer (no salary band is recommended from fewer than 10) |

### Hiring outlook

A points score on demand pressure:

- Volume: ≥ 100 postings scores +2, ≥ 40 scores +1.
- Breadth: ≥ 30 distinct employers scores +2, ≥ 12 scores +1.
- Freshness: ≥ 50% posted in the last 14 days scores +1.
- Seniority: 5+ years requested scores +1.
- Budget: a client maximum below the market median scores +1.

A total of 2 or less is **Favourable**, 3–4 is **Competitive**, and 5 or more is **Hard to fill**. The reasons are shown next to the label.

## API

Base URL `http://localhost:8000`. All responses are JSON unless noted.

### Runs

| Method & path | Description |
| --- | --- |
| `POST /api/runs` | Start a run. Blocks until the first pause or completion. Returns the session. |
| `POST /api/runs/stream` | Same, as Server-Sent Events. |
| `POST /api/runs/{id}/resume` | Resume a paused run (payloads below). |
| `POST /api/runs/{id}/resume/stream` | Same, as SSE. |
| `POST /api/runs/{id}/retry` | Re-run from the last checkpoint after a failure. |
| `GET /api/runs?clientId=` | Research history. |
| `GET /api/runs/{id}` | Full session: requirements, plan, pending pause, timeline, brief, evidence. |
| `DELETE /api/runs/{id}` | Delete a run. |
| `GET /api/runs/{id}/postings` | All fetched postings with extraction and relevance. |
| `GET /api/runs/{id}/brief.json` | Brief as JSON. |
| `GET /api/runs/{id}/brief.md` | Brief as Markdown (text/plain). |
| `POST /api/runs/{id}/chat` | Ask about the brief, or request a change (which starts a refine run). |
| `POST /api/intake/draft-chat` | Conversational drafting of a request before starting a run. |

Start body (UI form shape; budgets are in LPA for INR and thousands otherwise):

```json
{
  "clientId": "client-ola",
  "rawRequest": "Hire SDE-1 Backend Engineer in Bangalore, compare against Uber",
  "requirements": {
    "roleTitle": "SDE-1 Backend Engineer",
    "location": "Bangalore",
    "experienceBand": "0-2 yrs",
    "workMode": "Hybrid",
    "currency": "INR",
    "targetBudgetMin": 10, "targetBudgetMax": 14,
    "prioritySkills": ["Python", "SQL"],
    "competitors": ["Uber"]
  },
  "requirePlanApproval": true
}
```

A flat body with `role`, `location`, `experience_min`, `competitors`, etc. is also accepted.

Resume payloads, by `session.pendingInterrupt.type`:

| Pause | Payload |
| --- | --- |
| `clarification` | `{"answers": {"q1": "2-5 years", "q2": "Bangalore"}}` |
| `plan_approval` | `{"action": "approve"}` · `{"action": "edit", "plan": {"title_variants": [...], "location": "...", "max_days_old": 60, "competitors": [...]}}` · `{"action": "cancel"}` |
| `brief_review` | `{"action": "approve"}` · `{"action": "edit", "corrections": {"suggested_title": "...", "salary_band": "...", "add_note": "..."}}` · `{"action": "refine", "instruction": "compare with Rapido"}` |

SSE events: `started` (thread id), `activity` (one timeline step), `node` (node finished), `error`, and a final `session` with the full session.

### Workspace and memory

| Method & path | Description |
| --- | --- |
| `GET /api/workspace` | Clients, sessions and settings in one call (UI bootstrap). |
| `GET/POST /api/clients`, `PUT/DELETE /api/clients/{id}` | Client profiles (currency, locations, competitors, research notes). |
| `GET/PUT /api/clients/{id}/preferences` | Per-client defaults used by `intake`. |
| `GET /api/clients/{id}/history[/{run_id}]` | Past briefs for a client. |
| `GET /api/clients/{id}/corrections` | Corrections remembered from brief reviews. |
| `GET/PUT /api/memory` | Global memory rules applied to every run. |
| `GET/PUT /api/settings` | Workspace settings (plan approval on/off, default currency and work mode). |
| `GET /api/health` | Configured models, sources (with circuit-breaker status) and database. |
| `GET /api/graph` | Mermaid source of the compiled graph. |

## Reliability

- **LLM:** retries with backoff, then the fallback model. If both fail, each step has a deterministic path (rule-based clarity check, template plan, regex skill extraction, template brief), so a run still completes, and the brief records which method was used.
- **Sources:** 20s timeout with one retry, 429 backoff, a circuit breaker per source, and a 24h response cache. A failed source becomes a run-note warning, not a crash.
- **State:** every step is checkpointed (PostgresSaver on Supabase, SqliteSaver locally), so paused runs survive restarts and failed runs resume from the last checkpoint with `/retry`. One lock per thread prevents double execution.

## Limitations

- **Demand, not supply:** postings show what employers are asking for, not how many candidates exist. The outlook is a demand-pressure proxy and the brief says so.
- **Low pay disclosure in India:** often under 15% of postings state pay, so INR salary bands frequently come out Low confidence or are withheld.
- **Snippets:** Adzuna returns truncated descriptions, so skills from Adzuna-only postings are under-counted.
- **Competitors:** companies that hire through their own careers sites may show few or no postings on public boards; the brief shows "none found" rather than guessing.
- **JSearch** needs an active RapidAPI subscription; without one it returns 403 and the run continues on the other two sources.
- **Board coverage:** the sample reflects what these three aggregators index in the chosen window; it is not a census of the market.
