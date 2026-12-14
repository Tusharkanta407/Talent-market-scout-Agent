/**
 * One-page assignment write-up → docs/writeup.pdf
 * Run from repo root: node scripts/make_writeup_pdf.mjs
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const require = createRequire(path.join(root, 'talentscout', 'package.json'));
const { jsPDF } = require('jspdf');

const doc = new jsPDF({ unit: 'pt', format: 'a4' });
const pageW = doc.internal.pageSize.getWidth();
const pageH = doc.internal.pageSize.getHeight();
const marginX = 40;
const marginTop = 36;
const marginBottom = 36;
const maxW = pageW - marginX * 2;
let y = marginTop;

function ensure(h) {
  if (y + h > pageH - marginBottom) {
    // keep to one page: shrink rather than overflow if possible
    return false;
  }
  return true;
}

function text(str, size, style = 'normal', gap = 4) {
  doc.setFont('helvetica', style);
  doc.setFontSize(size);
  const lines = doc.splitTextToSize(str, maxW);
  const lineH = size * 1.28;
  if (!ensure(lines.length * lineH + gap)) {
    // squeeze remaining onto page
  }
  doc.text(lines, marginX, y);
  y += lines.length * lineH + gap;
}

function heading(str) {
  y += 4;
  text(str, 11, 'bold', 5);
}

text('Talent Market Scout — One-Page Write-Up', 14, 'bold', 6);
text(
  'Repo: github.com/Tusharkanta407/Talent-market-scout-Agent  ·  API: Railway  ·  UI: Vercel',
  8,
  'normal',
  10
);

heading('Architecture');
text(
  'LangGraph StateGraph over typed TalentScoutState. Nodes own one job; routing and pauses live in the graph, not the UI.',
  9,
  'normal',
  3
);
text(
  'Flow: intake → assess_clarity → (clarify | skip) → draft_plan → approve_plan → fetch_postings → assess_coverage → (broaden ≤2×) → parallel analyse_batch via Send → merge_analysis → draft_brief → review_brief → persist_run.',
  9,
  'normal',
  3
);
text(
  'Why: clear requests skip clarify; broadening is an explicit capped edge; Send keeps LLM batches bounded; salary/demand/outlook are deterministic Python; LLM drafts narrative/skills with keyword fallback so counts and pay stay auditable.',
  9,
  'normal',
  3
);
text(
  'Stack: FastAPI + SSE; Adzuna/JSearch/SerpApi as LangChain @tools with normalize + cross-source dedupe; Postgres checkpointer + Store (Supabase); React UI renders interrupts and evidence only.',
  9,
  'normal',
  3
);
text(
  'State groups: identity (thread_id, client_id); intake; clarity Q&A; approved plan; postings + coverage/broaden; batch analyses → merged stats; brief JSON/markdown; review corrections; run notes.',
  9,
  'normal',
  8
);

heading('Human-in-the-loop');
text(
  'Three interrupt() checkpoints; resume is always Command(resume=…) on the same thread_id via the checkpointer.',
  9,
  'normal',
  3
);
text(
  '1) Clarify — when intake is ambiguous; resume with answers to 1–3 questions (skipped if clear).  2) Plan approval — after plan draft; resume with approve, cancel, or edited fields.  3) Brief review — after structured brief; resume with approve, corrections, or refine (loops back).',
  9,
  'normal',
  3
);
text(
  'UI HITL cards and live activity surface pauses; chat can refine post-brief but does not replace graph interrupts.',
  9,
  'normal',
  8
);

heading('Failure modes');
text(
  'Thin markets / API gaps: one source down or sparse local postings → low N, Low confidence, broaden retries; we never invent salaries or posting counts.',
  9,
  'normal',
  3
);
text(
  'Salary disclosure bias: many ads omit pay → wider bands and lower salary confidence; disclosed-only medians can misrepresent the full market.',
  9,
  'normal',
  3
);
text(
  'Title/location ambiguity: underspecified roles (e.g. “Engineer, Texas”) pull the wrong corpus unless clarify/plan edits catch it; over-broad queries inflate competitor noise.',
  9,
  'normal',
  3
);
text(
  'LLM outages: primary → fallback model; skill extraction → keywords; brief still ships with heuristic draft and warnings in run notes. Ops: direct Supabase IPv6 can fail from some hosts (use pooler); Railway SQLite is ephemeral across deploys.',
  9,
  'normal',
  8
);

heading("What's next");
text(
  'Deeper competitor title mapping and role taxonomies; stronger evidence ranking (recency × relevance); multi-market compare in one brief; CSM templates and scheduled re-runs; eval harness on frozen posting fixtures for confidence/outlook regressions; managed IPv4-stable Postgres beside the API.',
  9,
  'normal',
  6
);

const out = path.join(root, 'docs', 'writeup.pdf');
fs.mkdirSync(path.dirname(out), { recursive: true });
doc.save(out);
console.log('Wrote', out);
