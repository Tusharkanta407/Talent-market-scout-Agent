# Talent Market Scout — Product & LangGraph Design

> Design-only document. No implementation yet.  
> Source of truth for architecture, state, flow, and build order.

---

## 1. What we understand

### Product

**Talent Market Scout** is an AI-powered talent market intelligence workspace for Joveo Customer Success Managers (CSMs).

A CSM enters a client’s hiring request. The agent clarifies what it needs, proposes a research plan, collects real job postings, analyses them with evidence, and produces a structured market brief the CSM can hand to the client.

### Primary user vs end customer

| Role | Who | How they use the product |
| ---- | --- | ------------------------ |
| **Primary user** | Joveo CSM | Uses the app end-to-end |
| **End customer** | Employer (e.g. Ola, Uber, Amazon) | Receives the brief via the CSM; does not use the app directly |

### Problem we solve

Today a CSM answers market questions by hand (volume, pay, skills, difficulty to hire). That takes hours and is rarely evidence-backed. We compress that into a guided, interruptible agent run with a client-ready brief.

### Scope boundary

We do **talent market intelligence** from job postings (demand, pay, skills, competitors’ hiring activity).

We do **not** do general company intelligence (why a competitor is growing, financials, news).

### Core principles

1. **Human-controlled** — CSM owns clarify, plan approve, and final review decisions.
2. **Evidence-backed** — every factual claim traces to real postings.
3. **Transparent** — CSM can see what the agent did and why.
4. **Context-aware** — remember client prefs, history, and corrections across sessions.
5. **Reliable** — missing data stays missing; never invent salaries or counts.

---

## 2. What we are committing to build

### Baseline (assignment mandatory + recommended + bonus)

| Feature | How we treat it |
| ------- | --------------- |
| LangGraph `StateGraph` | Required |
| Typed graph state | Required — explainable field by field |
| HITL clarify via `interrupt()` + `Command(resume=...)` | Required |
| Checkpointer (same thread resume) | Required |
| Conditional routing (clarify / skip; enough / retry) | Required |
| Jobs API as LangChain `@tool` | Required |
| Structured brief via Pydantic | Required |
| JSON + Markdown report | Required |
| Interactive frontend (Next.js) | Required for us |
| Public deployment | Required for us |
| Second HITL: search plan approval | Required for us |
| Parallel batch analysis (`Send`) | Required for us |
| LLM retries + fallback model | Required for us |
| Long-term memory (LangGraph `Store`) | Required for us |

### Product differentiators (beyond the PDF)

| Feature | Why it matters for a CSM |
| ------- | ------------------------ |
| Client account workspace | Separate research per client (Ola vs Uber vs Amazon) |
| Multi-source research | Broader coverage; normalized job schema |
| Competitor intelligence | Compare salaries, volume, skills, titles for named rivals |
| Evidence verification | Click from insight → supporting postings |
| Conversational refinement | Post-brief follow-ups (“focus on Python”, “compare Uber”) |
| Context-aware memory | Prefs, corrections, preferred formats across runs |
| Live agent activity | Show tools, fetch counts, broaden reasons |
| Report approval (HITL 3) | CSM edits/approves before client share |
| Research history | Revisit and compare past briefs |

### Explicit non-goals (v1)

- Scraping sites whose ToS forbid it
- Training / fine-tuning models on client data
- Full CRM / campaign management
- Business / financial competitor analysis

---

## 3. Six-layer architecture

```
┌─────────────────────────────────────────────────────────┐
│ 01  CSM Experience Layer                                 │
│     Next.js · Client workspace · Interactive reports     │
├─────────────────────────────────────────────────────────┤
│ 02  Human Interaction Layer                              │
│     Clarify · Plan approve · Report review · Refine      │
├─────────────────────────────────────────────────────────┤
│ 03  Agent Orchestration Layer                            │
│     LangGraph · State · Routing · Parallel Send          │
├─────────────────────────────────────────────────────────┤
│ 04  Data Collection Layer                                │
│     LangChain tools · Jobs APIs · Normalization · Dedupe │
├─────────────────────────────────────────────────────────┤
│ 05  Intelligence Layer                                   │
│     LLM analysis · Stats · Validation · Confidence       │
├─────────────────────────────────────────────────────────┤
│ 06  Memory & Persistence Layer                           │
│     Checkpoints · Store · Research history · Clients     │
└─────────────────────────────────────────────────────────┘
```

| Layer | Responsibility | Must not do |
| ----- | -------------- | ----------- |
| CSM Experience | Capture input, render pauses, show activity, export brief | Own agent logic |
| Human Interaction | Define when/why we pause and what resume payload looks like | Fetch or invent data |
| Agent Orchestration | Nodes, edges, interrupts, fan-out/fan-in | Hardcode market facts |
| Data Collection | Call APIs, normalize, dedupe, broaden | Analyse or write the brief |
| Intelligence | Demand / pay / skills / outlook / confidence | Persist long-term prefs |
| Memory & Persistence | Thread checkpoints, Store prefs, history, clients | Decide routing |

---

## 4. CSM user journey

```
Start
  │
  ▼
[1] Open workspace → pick/create Client account
  │
  ▼
[2] Submit hiring request
      (role, location, seniority, remote/onsite, currency,
       free-text requirements, optional competitors)
  │
  ▼
[3] HITL 1 — Clarify (only if ambiguous)
      CSM answers 1–3 questions → resume same thread
  │
  ▼
[4] Agent drafts research plan
  │
  ▼
[5] HITL 2 — Approve / edit plan
      CSM edits titles, location, dates, target N, competitors → resume
  │
  ▼
[6] Fetch → dedupe → enough? → broaden ≤2 times
      Live activity: tools called, counts, broaden reason
  │
  ▼
[7] Parallel batch analysis (Send) → merge
  │
  ▼
[8] Structured brief (JSON + Markdown) + evidence links
  │
  ▼
[9] HITL 3 — Review / correct / approve
      or request refinement → loop back into graph
  │
  ▼
[10] Client-ready brief · save to research history
  │
  ▼
[11] Optional: conversational refinement
       (“Focus on Python”, “Compare with Uber”)
```

---

## 5. Human-in-the-loop strategy (3 checkpoints)

| Checkpoint | When | Required by | Resume payload |
| ---------- | ---- | ----------- | -------------- |
| **HITL 1 — Clarify** | Request ambiguous or underspecified | Assignment (must use `interrupt`) | Answers to 1–3 questions |
| **HITL 2 — Approve plan** | After plan node | Assignment recommended | Approve **or** edited plan fields |
| **HITL 3 — Review brief** | After brief generated | Our enhancement | Approve / corrections / refine instruction |

### Rules

- If the request is already clear → **skip HITL 1** (conditional edge).
- HITL 1 and HITL 2 must use LangGraph `interrupt()` + `Command(resume=...)` + checkpointer on the **same thread_id**.
- A chat UI that “asks questions” without graph interrupt does **not** satisfy the assessment.
- HITL 3 can also use `interrupt()` so refinement stays inside the same run, or start a linked follow-up run that loads prior state from Store/history — decide in implementation, prefer interrupt for interview clarity.

---

## 6. LangGraph — conceptual state

Typed state is the single source of truth for one research run. Fields below are design names; final Python types come later.

### 6.1 Identity & workspace

| Field | Purpose |
| ----- | ------- |
| `thread_id` | Checkpointer thread (resume key) |
| `run_id` | Unique research run id |
| `client_id` | Account workspace (Ola, Uber, …) |
| `client_name` | Display name |
| `csm_user_id` | Who is running the research |

### 6.2 Intake

| Field | Purpose |
| ----- | ------- |
| `raw_request` | Original free-text / form payload |
| `role` | Hiring role / title |
| `location` | City / region / country |
| `seniority` | e.g. SDE-1, mid, senior (optional) |
| `work_mode` | remote / hybrid / onsite (optional) |
| `currency` | Target currency for pay analysis |
| `salary_period` | Prefer annual (normalize into this) |
| `requirements_text` | Skills / JD notes from CSM |
| `competitors` | List of competitor names (optional) |
| `experience_min` / `experience_max` | Years if provided |

### 6.3 Clarification (HITL 1)

| Field | Purpose |
| ----- | ------- |
| `is_request_clear` | Routing flag |
| `clarifying_questions` | 1–3 questions shown to CSM |
| `clarification_answers` | Resume answers merged into intake |
| `assumptions` | Explicit assumptions if still thin |

### 6.4 Search plan (HITL 2)

| Field | Purpose |
| ----- | ------- |
| `search_plan` | Titles variants, location, date range, target count, filters, competitors |
| `plan_approved` | Boolean after HITL 2 |
| `plan_edits` | CSM overrides applied before fetch |

### 6.5 Collection

| Field | Purpose |
| ----- | ------- |
| `postings` | Normalized job records (deduped) |
| `posting_count` | Convenience count |
| `fetch_attempts` | How many fetch cycles so far |
| `max_fetch_retries` | Cap = 2 broaden retries (assignment) |
| `enough_postings` | Routing flag |
| `min_postings_threshold` | e.g. 20 (justify in write-up) |
| `broaden_history` | What was broadened and why |
| `fetch_errors` | Rate limits / timeouts (graceful) |
| `sources_used` | Which APIs/tools contributed |

### 6.6 Analysis

| Field | Purpose |
| ----- | ------- |
| `batches` | Posting id groups for `Send` |
| `batch_results` | Per-batch partial analyses |
| `merged_analysis` | Demand + compensation + skills (+ competitor slice) |
| `analysis_warnings` | Sparse salary, niche role, etc. |

### 6.7 Brief & review (HITL 3)

| Field | Purpose |
| ----- | ------- |
| `brief_json` | Structured brief (Pydantic-shaped) |
| `brief_markdown` | Readable export |
| `insights` | Each with confidence + evidence_count + posting_ids |
| `recommendations` | Title, salary band, skills to lead with |
| `hiring_outlook` | Favourable / Competitive / Hard to fill + reason |
| `run_notes` | Questions asked, answers, counts, assumptions, retries |
| `brief_approved` | After HITL 3 |
| `csm_corrections` | Edits applied before export |
| `refine_instruction` | If CSM requests more research |

### 6.8 Activity & memory hooks

| Field | Purpose |
| ----- | ------- |
| `activity_log` | Live feed entries (tool, counts, decisions) |
| `store_keys_touched` | Which long-term memory keys were read/written |
| `parent_run_id` | If this run is a refinement of a prior brief |

### Design notes on state

- Prefer **append-only lists** for `activity_log`, `broaden_history`, `batch_results` (reducer-friendly).
- Never put API secrets in state.
- Missing salary fields stay `null` — LLM must not fill them with guesses.
- Evidence: insights carry `posting_ids[]` so the UI can open supporting jobs.

---

## 7. LangGraph — nodes

| Node | Layer | What it does | Writes to state |
| ---- | ----- | ------------ | --------------- |
| `intake` | Orchestration | Normalize form/chat into typed intake; load Store prefs for client | intake fields, prefs overlay |
| `assess_clarity` | Orchestration | Decide if request is clear; draft questions if not | `is_request_clear`, `clarifying_questions` |
| `clarify_interrupt` | Human | `interrupt()` with questions; wait for answers | `clarification_answers`; merge into intake |
| `draft_plan` | Orchestration | Title variants, location, dates, target N, competitor filters | `search_plan` |
| `approve_plan_interrupt` | Human | `interrupt()` with plan; CSM approves or edits | `plan_approved`, `plan_edits`, updated `search_plan` |
| `fetch_postings` | Data | Tool-calling model uses jobs tools; normalize + dedupe | `postings`, counts, errors, activity |
| `assess_coverage` | Orchestration | Enough relevant postings? | `enough_postings`, maybe broaden suggestion |
| `broaden_plan` | Orchestration | Widen titles/location/dates (≤2 retries) | updated `search_plan`, `broaden_history`, `fetch_attempts` |
| `split_batches` | Orchestration | If >200 (or context limit), split for `Send` | `batches` |
| `analyse_batch` | Intelligence | Worker node: demand/pay/skills slice per batch | one `batch_results` item |
| `merge_analysis` | Intelligence | Merge batches; compute medians, skill counts, competitors | `merged_analysis` |
| `generate_brief` | Intelligence | Pydantic structured output → JSON + Markdown | `brief_*`, insights, outlook, run_notes |
| `review_interrupt` | Human | HITL 3: approve / correct / refine | `brief_approved`, corrections, or `refine_instruction` |
| `apply_corrections` | Orchestration | Merge CSM edits into brief | updated brief |
| `persist_run` | Memory | Save brief + evidence to history; update Store prefs | history ids, store keys |
| `prepare_refine` | Orchestration | If refine requested, adjust plan/intake and re-enter fetch or analyse | refined intake/plan, `parent_run_id` |

Supporting tools (not graph nodes, but bound tools):

| Tool | Purpose |
| ---- | ------- |
| `search_jobs` (primary Adzuna) | Fetch postings by query/location/date |
| `search_jobs_secondary` (optional) | Extra public API if P3 multi-source |
| `normalize_job` (internal helper) | Map provider payload → common schema |
| `get_client_prefs` / `save_client_prefs` | Store read/write |

---

## 8. LangGraph — routing & state flow

### 8.1 Main graph flow (ASCII)

```
                    START
                      │
                      ▼
                   intake
                      │
                      ▼
               assess_clarity
                      │
         ┌────────────┴────────────┐
         │ clear?                  │ not clear?
         ▼                         ▼
    draft_plan              clarify_interrupt
         │                         │
         │◄────────────────────────┘  (answers merged)
         ▼
 approve_plan_interrupt
         │
         ▼
   fetch_postings
         │
         ▼
  assess_coverage
         │
    ┌────┴─────────────────────────┐
    │ enough OR retries exhausted  │ not enough AND retries left
    ▼                              ▼
 split_batches                broaden_plan
    │                              │
    │                              └──► fetch_postings
    ▼
 analyse_batch  ◄─── Send(fan-out) per batch
    │
    ▼
 merge_analysis
    │
    ▼
 generate_brief
    │
    ▼
 review_interrupt
    │
    ├─ approve ──────────► apply_corrections? ► persist_run ► END
    ├─ corrections only ─► apply_corrections ► persist_run ► END
    └─ refine ───────────► prepare_refine ► (draft_plan or fetch_postings)
```

### 8.2 The two assignment-critical decisions

**Decision A — Request clear?**

```
assess_clarity
    │
    ├─ YES → draft_plan
    └─ NO  → clarify_interrupt → (resume) → draft_plan
```

**Decision B — Enough postings?**

```
assess_coverage
    │
    ├─ YES → split_batches
    ├─ NO and fetch_attempts ≤ max → broaden_plan → fetch_postings
    └─ NO and retries exhausted → split_batches
         (continue with what we have; declare thin sample in run_notes + Low confidence)
```

### 8.3 Parallel analysis (`Send`)

```
split_batches
    │
    ├── Send(batch_0) → analyse_batch ─┐
    ├── Send(batch_1) → analyse_batch ─┼─► merge_analysis
    └── Send(batch_n) → analyse_batch ─┘
```

Trigger batching when posting count exceeds context-safe size (assignment: **>200**). Smaller runs can still use a single batch for uniform code paths.

### 8.4 Confidence & outlook (design rules)

**Confidence tags** (justify thresholds in write-up; example defaults):

| Tag | Example rule of thumb |
| --- | --------------------- |
| High | Consistent signal across many postings (e.g. skill in ≥40% of N≥50) |
| Medium | Partial/mixed (smaller N or inconsistent pay disclosure) |
| Low | Thin sample, niche location, or insight based on few disclosing salaries |

**Hiring outlook** — exactly one per brief:

| Outlook | Meaning |
| ------- | ------- |
| Favourable | Plenty of talent relative to demand; standard pay competitive |
| Competitive | Many employers chasing same profile; pay and JD quality matter |
| Hard to fill | Scarce talent or high demand; long TTH or premium pay |

Outlook must cite evidence counts; if data is thin, prefer **Competitive** or **Hard to fill** with Low confidence rather than fabricating Favourable.

---

## 9. Normalized job record (data contract)

Every posting from every source becomes:

| Field | Notes |
| ----- | ----- |
| `job_id` | Stable id (source + provider id) |
| `title` | Raw title |
| `company` | Employer name |
| `location` | As normalized as possible |
| `experience_min` / `experience_max` | Nullable |
| `skills` | List; spelling variants merged later in analysis |
| `salary_min` / `salary_max` | Nullable — never invent |
| `currency` | Nullable until converted to run currency |
| `salary_period` | hourly / monthly / annual — normalize for analysis |
| `posted_date` | Nullable |
| `source` | Provider name |
| `source_url` | Nullable |
| `raw_ref` | Optional pointer for debugging (not shown to client) |

**Deduping (design):** prefer composite of normalized title + company + location (+ url if present).

---

## 10. Brief output contract

Every run produces **both**:

1. **JSON** — Pydantic-validated structure  
2. **Markdown** — CSM/client readable

### Required sections

| Section | Content |
| ------- | ------- |
| Summary | 2–3 sentences on market for role + location |
| Insights | Each with confidence tag + posting count + evidence ids |
| Recommendations | Suggested title, salary band, top skills for JD |
| Hiring outlook | One of three + one-line reason |
| Run notes | Questions/answers, postings analysed, assumptions, broaden steps |
| Competitor slice (enhancement) | Per named competitor: volume, pay if available, skills |
| Evidence index (enhancement) | Map insight → posting ids for UI drill-down |

---

## 11. Functional requirements (CSM can…)

### Workspace

- Create/select a **client account**
- Start **new research** with role, location, optional seniority, work mode, currency, requirements, competitors
- See **live agent activity** during a run
- Answer **clarifying questions** without losing the run
- **Approve or edit** the search plan
- Open **evidence** behind any insight
- **Approve, correct, or refine** the brief
- **Export** JSON and Markdown
- Browse **research history** per client
- Ask **follow-up refinement** questions after a brief

### Agent must…

- Pause/resume correctly on the same thread
- Call real jobs tools (model-driven tool calling)
- Broaden search at most **twice**, then continue honestly
- Batch-analyse large result sets
- Emit structured output only through schemas
- Tag confidence; never fabricate missing salaries
- Survive rate limits, timeouts, vague answers, sparse markets

### System must…

- Keep secrets in `.env` only
- Checkpoint interrupted runs
- Persist prefs in LangGraph Store
- Deploy a publicly reachable app
- Remain explainable node-by-node in interview

---

## 12. Non-functional requirements (design targets)

| Area | Target |
| ---- | ------ |
| Reliability | No crash on empty results, API 429/5xx, malformed LLM output (retry → fallback) |
| Traceability | Every numeric insight has N and posting ids |
| Latency | Prefer streaming/activity updates over silent long waits |
| Security | No keys in repo; public repo with `.env.example` |
| Explainability | Graph, state, and HITL demos in ≤3 min recording |
| Cost control | Cap postings fetched; batch sensibly; avoid scrapers |

---

## 13. Data sources & feasibility (to verify before locking)

| Source | Role | Priority | Constraint |
| ------ | ---- | -------- | ---------- |
| Adzuna API | Primary structured jobs | P0 | Free key; check country coverage, salary fill rate, rate limits |
| Second public jobs API | Coverage | P3 | Only if ToS + key allow |
| Google / career pages | Competitor deep-dive | Later | No forbidden scraping |
| LangGraph Store | Prefs / memory | P1 | Local or deployed store backend |
| Checkpointer | HITL resume | P0 | `MemorySaver` ok for demo; durable store for deploy |

**Open feasibility checks (Phase 7):**

- [ ] Adzuna: India (Bangalore) + US (Texas) coverage
- [ ] Share of postings with usable salary
- [ ] Rate limits vs our target N and retries
- [ ] Deploy target (e.g. Vercel frontend + API host for LangGraph)
- [ ] Which LLM provider for primary + fallback

---

## 14. Memory model

| Type | Mechanism | Remembers | Requirement |
| ---- | --------- | --------- | ----------- |
| Graph state | Typed state | Current run only | Mandatory |
| Checkpointer | `MemorySaver` / durable | Pause position + state for thread | Mandatory |
| Long-term Store | LangGraph `Store` | Client prefs (currency, location bias, format) | Bonus → our baseline |
| Research history | DB / files | Past briefs, evidence, refinements | Our enhancement |

Memory improves **context**, not truth. Accuracy comes from postings + validation + prompts.

---

## 15. Build priority (implementation order)

| Priority | Scope | Goal |
| -------- | ----- | ---- |
| **P0** | Mandatory assessment graph: intake → clarify → plan → fetch → retry → analyse → brief | Pass the brief; correct HITL resume |
| **P1** | Plan approval HITL, Next.js UI, deploy, Store memory, retries/fallback, `Send` batches | Full baseline table |
| **P2** | Evidence UI, competitor slice, refinement loop, HITL 3 review | Differentiated CSM product |
| **P3** | Client workspace CRUD, multi-source normalize, research history compare | Complete workspace |

**Risk rule:** Never sacrifice correct salary math, HITL resume, or structured output for a P2/P3 feature.

---

## 16. Deliverables map (still required by Joveo)

| Deliverable | Design implication |
| ----------- | ------------------ |
| Public GitHub repo | Clean structure; no `Assignment.md` / PDF in repo |
| README + `.env.example` | Setup for Adzuna + LLM + how to run UI |
| `samples/` two runs | (1) clear path no HITL 1 (2) ambiguous path with clarify |
| 1-page write-up | Architecture, HITL, failures, what’s next |
| 2–3 min demo | Graph + live pause/resume + brief |

---

## 17. Interview explainability checklist

Be ready to walk field-by-field and node-by-node:

1. Why each state field exists  
2. Where `interrupt()` fires and what `Command(resume=...)` carries  
3. How conditional edges encode the two decisions  
4. How tools are bound and when the model may call them  
5. How batches fan out with `Send` and merge  
6. How confidence thresholds were chosen  
7. What fails on sparse markets / missing pay / API errors  
8. What Store remembers vs what stays in thread state  

---

## 18. Next design steps (still no code)

Before implementation:

1. **Functional requirements freeze** — this doc §11 as v1 contract  
2. **NFR freeze** — §12  
3. **API feasibility** — complete §13 checklist  
4. **Exact state schema** — turn §6 into final field list + reducers  
5. **Exact edge table** — from_node → condition → to_node  
6. **UI wireframes** — intake, three interrupt screens, activity, brief + evidence  
7. **Then** implementation starting at P0  

---

## 19. One-line product definition

> An interruptible LangGraph agent, wrapped in a CSM workspace, that turns a client hiring request into an evidence-backed talent market brief — with plan control, transparent tool use, and human approval before anything reaches the client.

---

*End of design document. Implementation starts only after API feasibility and edge table are confirmed.*
