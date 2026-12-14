# Talent Market Scout

**Evidence-backed talent market intelligence for [Joveo](https://www.joveo.com/) Customer Success Managers.**

Turn a hiring request — *“SDE-1 Backend Engineer, Bangalore, ₹10–14 LPA, compare with Uber”* — into a structured market brief: demand, advertised pay, in-demand skills, competitor activity, and hiring outlook. Every number traces back to real job postings.

Built as a **LangGraph** agent with three human-in-the-loop pauses (clarify → approve plan → review brief), multi-source job fetch, deterministic analysis, and client memory.

---

## Live links

| | |
| --- | --- |
| **Live app** | [talentscout-wheat.vercel.app](https://talentscout-wheat.vercel.app) |
| **API health** | [Railway `/api/health`](https://talent-market-scout-agent-production-e78fa0e6.up.railway.app/api/health) |
| **Demo video** | [Loom walkthrough (2–3 min)](https://www.loom.com/share/fc2c775161d44565ad352ea32d86235e) |
| **Write-up** | [docs/WRITEUP.md](./docs/WRITEUP.md) · [PDF](./docs/writeup.pdf) · [HTML](./docs/writeup.html) |
| **Samples** | [samples/clear](./samples/clear) · [samples/ambiguous](./samples/ambiguous) |
| **Joveo** | [joveo.com](https://www.joveo.com/) — agentic recruiting platform this product is designed for |

---

## Why it exists

Joveo CSMs advise employers on hiring strategy. Today that often means manual research across job boards. Talent Market Scout compresses that into a guided, interruptible agent run: clarify the request, approve the search plan, inspect evidence, and approve a client-ready brief — without inventing salaries or posting counts.

---

## Features

- **LangGraph `StateGraph`** with typed state, conditional routing, and checkpointed resume on the same `thread_id`
- **3 HITL interrupts:** clarify (if vague) · plan approval · brief review / refine
- **Multi-source jobs:** Adzuna, JSearch, SerpApi (Google Jobs) as LangChain `@tool`s, with cross-source dedupe
- **Parallel analysis** via `Send` fan-out; salary / demand / outlook computed in deterministic Python
- **Evidence-backed brief:** JSON + Markdown/PDF export; “N of M” links open supporting postings
- **Client memory:** preferences, corrections, and research history (Supabase Postgres)
- **Reliable by design:** LLM fallback, source circuit breakers, broaden capped at 2, offline test suite

---

## Architecture (short)

```
CSM (React UI · Vercel)
        │
        ▼
FastAPI + SSE (Railway)
        │
        ▼
LangGraph agent
  ├─ Tools: Adzuna · JSearch · SerpApi
  ├─ Analysis: salary · skills · demand · outlook
  └─ Memory: Postgres checkpoints + Store
```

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

| Layer | Responsibility |
| --- | --- |
| Experience | React workspace: HITL cards, live activity, evidence, brief |
| Orchestration | LangGraph nodes, interrupts, `Send` batches, routing |
| Data | Job APIs → normalize → dedupe → cache |
| Intelligence | Deterministic stats + LLM narrative (never invents numbers) |
| Persistence | Checkpoints (pause/resume) + client Store |

Repo layout:

```
backend/       FastAPI + LangGraph agent (Python 3.12)
talentscout/   React 19 + Vite UI (Vercel)
scripts/       CLI demo + sample / write-up generators
samples/       Clear + ambiguous live runs
docs/          One-page write-up + demo script
DESIGN.md      Product & graph design notes
```

---

## Quick start

**Prerequisites:** Python 3.12, Node 20+, [OpenRouter](https://openrouter.ai/) key, and at least one job-source key.

```powershell
# 1. Secrets (never commit .env)
copy .env.example .env

# 2. Backend
cd backend
python -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt
.\.venv\Scripts\python -m uvicorn app.api.main:app --port 8000

# 3. Frontend (second terminal)
cd talentscout
npm install --legacy-peer-deps
npm run dev            # http://localhost:3000 → proxies /api to BACKEND_URL
```

Health: [http://localhost:8000/api/health](http://localhost:8000/api/health)

### Environment

| Variable | Purpose |
| --- | --- |
| `OPENROUTER_API_KEY` | LLM via OpenRouter |
| `LLM_MODEL`, `LLM_FALLBACK_MODEL` | Defaults: `openai/gpt-4o-mini`, `anthropic/claude-haiku-4.5` |
| `ADZUNA_APP_ID`, `ADZUNA_APP_KEY` | Adzuna |
| `JSEARCH_RAPIDAPI_KEY` | JSearch (RapidAPI subscription) |
| `SERPAPI_API_KEY` | Google Jobs via SerpApi |
| `DATABASE_URL` | Supabase/Postgres (prefer **pooler** URL). Empty → local SQLite |
| `CORS_ORIGINS` | Allowed frontend origins (include Vercel URL in prod) |

Any subset of sources works. A missing or failing source is skipped and reported in run notes.

### CLI, samples, tests

```powershell
cd backend
.\.venv\Scripts\python ..\scripts\run_cli.py "Data Analyst" "Bangalore"
.\.venv\Scripts\python ..\scripts\run_cli.py --resume <thread_id>
.\.venv\Scripts\python ..\scripts\make_samples.py
.\.venv\Scripts\python -m pytest -q          # offline graph + analysis tests
```

```powershell
cd talentscout
npx tsx --test src/lib/researchLogic.test.ts
npm run lint
```

### Docker (backend)

```powershell
docker build -f backend/Dockerfile -t talentscout-api .
docker run --env-file .env -p 8000:8000 talentscout-api
```

---

## Deploy

| Service | Host | URL |
| --- | --- | --- |
| Frontend | Vercel | https://talentscout-wheat.vercel.app |
| Backend | Railway | https://talent-market-scout-agent-production-e78fa0e6.up.railway.app |

**Railway:** root `railway.toml` → `backend/Dockerfile`, port **8000**, same env as `.env`. Use Supabase **pooler** for `DATABASE_URL` (IPv4). Set `CORS_ORIGINS` to the Vercel origin.

**Vercel:** Root Directory = `talentscout`, env:

```text
VITE_API_BASE_URL=https://talent-market-scout-agent-production-e78fa0e6.up.railway.app
```

Leave `VITE_API_BASE_URL` empty for local `npm run dev` so `/api` stays proxied by `server.ts`.

---

## How the agent works

| Node | What it does |
| --- | --- |
| `intake` | Normalises the request; loads client memory (locations, competitors, corrections). |
| `assess_clarity` / `clarify` | Detects missing essentials. Vague → `interrupt()` with up to 3 questions (≤2 rounds). |
| `draft_plan` / `approve_plan` | Title variants, queries, date window, competitors. CSM approve / edit / cancel. |
| `fetch_postings` | LLM calls `search_jobs` / `search_competitor_jobs` (or deterministic fallback). Cache + cross-source dedupe. |
| `assess_coverage` / `broaden_plan` | Under 25 postings: widen window / metro / looser titles. Max 2 broadenings. |
| `analyse_batch` (×N) | `Send` fan-out (25/batch, retries). LLM skills + relevance; regex fallback. |
| `merge_analysis` | Pure Python: filter, salary, skills, demand, confidence, outlook. |
| `generate_brief` / `review_brief` | LLM phrases computed facts only. Approve / correct / refine. |
| `persist_run` | History + client memory for the next run. |

Activity streams to the UI via LangGraph’s custom stream writer.

### Where numbers come from

All figures are computed in `backend/app/analysis/`. The LLM only writes sentences around them; every insight carries supporting posting IDs.

- **Salary:** employer-disclosed pay only; annualised and converted; Adzuna *predicted* salaries discarded.
- **Skills:** alias table (`js` → JavaScript) counted once per posting.
- **Relevance:** LLM job-function judgment + code seniority filters.

### Confidence thresholds

| Metric | High | Medium | Low |
| --- | --- | --- | --- |
| Demand volume | ≥ 50 relevant | ≥ 20 | fewer |
| Skill share | N ≥ 50 and share ≥ 30% | N ≥ 20 and share ≥ 20% | otherwise |
| Salary | ≥ 30 disclosed and ≥ 25% disclosure | ≥ 10 disclosed | fewer |

### Hiring outlook

Points on demand pressure (volume, employer breadth, freshness, seniority, budget vs median).  
**≤2 Favourable** · **3–4 Competitive** · **≥5 Hard to fill**, with reasons shown next to the label.

---

## API (summary)

Base URL (local): `http://localhost:8000` · Production: Railway origin above.

| Method & path | Description |
| --- | --- |
| `POST /api/runs` · `/stream` | Start a run (blocking or SSE) |
| `POST /api/runs/{id}/resume` · `/stream` | Resume HITL pause |
| `POST /api/runs/{id}/retry` | Resume from last checkpoint after failure |
| `GET /api/runs/{id}` | Full session |
| `GET /api/runs/{id}/postings` | Evidence postings |
| `GET /api/runs/{id}/brief.json` · `brief.md` | Exports |
| `POST /api/runs/{id}/chat` | Ask about brief / start refine |
| `GET /api/workspace` | Clients, sessions, settings |
| `GET /api/health` | Models, sources, persistence |
| `GET /api/graph` | Mermaid of compiled graph |

**Resume payloads**

| Pause | Payload |
| --- | --- |
| `clarification` | `{"answers": {"q1": "…"}}` |
| `plan_approval` | `{"action": "approve"}` · `edit` · `cancel` |
| `brief_review` | `{"action": "approve"}` · `edit` / corrections · `refine` |

SSE events: `started`, `activity`, `node`, `error`, final `session`.

---

## Reliability

- **LLM:** retry + fallback model; deterministic path per step if both fail.
- **Sources:** timeout, 429 backoff, circuit breaker, 24h cache; failed source → warning, not crash.
- **State:** PostgresSaver (Supabase) / SqliteSaver locally; `/retry` from last checkpoint.

---

## Limitations

- Postings measure **employer demand**, not candidate supply.
- Low pay disclosure (common in India) → Low confidence or withheld salary bands.
- Adzuna snippets under-count skills vs full descriptions.
- Competitors that hire only on careers sites may show “none found”.
- JSearch needs an active RapidAPI plan; without it the run continues on other sources.
- Aggregator coverage is a sample of the market, not a census.

---

## Submission pack

| Deliverable | Link |
| --- | --- |
| Live product | https://talentscout-wheat.vercel.app |
| Demo video | https://www.loom.com/share/fc2c775161d44565ad352ea32d86235e |
| API | https://talent-market-scout-agent-production-e78fa0e6.up.railway.app/api/health |
| Write-up | [docs/WRITEUP.md](./docs/WRITEUP.md) / [docs/writeup.pdf](./docs/writeup.pdf) |
| Clear sample | [samples/clear](./samples/clear) |
| Ambiguous sample | [samples/ambiguous](./samples/ambiguous) |
| Built for | [Joveo](https://www.joveo.com/) |

---

## License

Built for assessment / portfolio use. Job-source and LLM keys remain your responsibility; do not commit `.env`.
