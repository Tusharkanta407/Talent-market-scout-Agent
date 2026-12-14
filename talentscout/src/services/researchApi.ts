import type {
  AgentMessage,
  AgentTimelineStep,
  ClientAccount,
  MarketBrief,
  MarketOutlook,
  MemoryItem,
  PlanEdits,
  ResearchRequirements,
  ResearchSession,
  WorkspaceSettings,
} from '../types/research';

// Locally, leave VITE_API_BASE_URL empty so /api is proxied by server.ts.
// On Vercel, set VITE_API_BASE_URL to the Railway backend origin (no trailing slash).
const API_BASE = String(import.meta.env.VITE_API_BASE_URL ?? '')
  .trim()
  .replace(/\/$/, '');

function apiUrl(path: string): string {
  return `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(apiUrl(path), {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  const text = await res.text();
  const data = text ? safeJson(text) : null;
  if (!res.ok) {
    const msg = (data && (data.detail || data.error)) || `${res.status} ${res.statusText}`;
    throw new Error(typeof msg === 'string' ? msg : JSON.stringify(msg));
  }
  return data as T;
}

function safeJson(text: string): any {
  try {
    return JSON.parse(text);
  } catch {
    return { error: text };
  }
}

// ---------------- workspace ----------------

interface SessionIndexEntry {
  id: string;
  clientId?: string | null;
  clientName?: string | null;
  shortTitle?: string;
  roleTitle?: string;
  location?: string;
  status?: ResearchSession['status'];
  errorMessage?: string | null;
  requirements?: Partial<ResearchRequirements>;
  pendingInterruptType?: string | null;
  outlook?: MarketOutlook | null;
  totalPostings?: number | null;
  medianPayFormatted?: string | null;
  approved?: boolean;
  createdAt?: string;
  updatedAt?: string;
  messages?: AgentMessage[];
}

/** Lightweight list entry -> session stub (full session is fetched when opened). */
export function sessionFromIndex(e: SessionIndexEntry): ResearchSession {
  const role = e.roleTitle ?? '';
  return {
    id: e.id,
    threadId: e.id,
    clientId: e.clientId ?? '',
    clientName: e.clientName,
    shortTitle: e.shortTitle || (role.length > 22 ? `${role.slice(0, 21)}…` : role),
    roleTitle: role,
    location: e.location ?? '',
    status: e.status ?? 'running',
    errorMessage: e.errorMessage,
    createdAt: e.createdAt ?? new Date().toISOString(),
    updatedAt: e.updatedAt ?? e.createdAt ?? new Date().toISOString(),
    requirements: e.requirements ?? {},
    pendingInterrupt: e.pendingInterruptType ? ({ type: e.pendingInterruptType } as ResearchSession['pendingInterrupt']) : null,
    timeline: [],
    clarifications: [],
    answeredClarifications: [],
    assumptions: [],
    searchPlan: null,
    brief: null,
    evidence: [],
    messages: e.messages ?? [],
    fetchErrors: [],
    broadenHistory: [],
    loaded: false,
    briefSummary: e.outlook
      ? { outlook: e.outlook, totalPostings: e.totalPostings, medianPayFormatted: e.medianPayFormatted, approved: Boolean(e.approved) }
      : null,
  };
}

export function normalizeSession(raw: ResearchSession): ResearchSession {
  return {
    ...raw,
    clientId: raw.clientId ?? '',
    createdAt: raw.createdAt ?? new Date().toISOString(),
    updatedAt: raw.updatedAt ?? raw.createdAt ?? new Date().toISOString(),
    loaded: true,
  };
}

export async function fetchWorkspaceData(): Promise<{
  clients: ClientAccount[];
  sessions: ResearchSession[];
  settings: WorkspaceSettings;
}> {
  const data = await api<{ clients: ClientAccount[]; sessions: SessionIndexEntry[]; settings: WorkspaceSettings }>(
    '/api/workspace'
  );
  return {
    clients: data.clients,
    sessions: data.sessions.map(sessionFromIndex),
    settings: data.settings,
  };
}

export function createClient(payload: Omit<ClientAccount, 'id' | 'createdAt' | 'updatedAt'>): Promise<ClientAccount> {
  return api('/api/clients', { method: 'POST', body: JSON.stringify(payload) });
}

export function updateClient(client: ClientAccount): Promise<ClientAccount> {
  return api(`/api/clients/${encodeURIComponent(client.id)}`, { method: 'PUT', body: JSON.stringify(client) });
}

export function saveSettings(settings: WorkspaceSettings): Promise<WorkspaceSettings> {
  return api('/api/settings', { method: 'PUT', body: JSON.stringify(settings) });
}

export function getSession(threadId: string): Promise<ResearchSession> {
  return api<ResearchSession>(`/api/runs/${encodeURIComponent(threadId)}`).then(normalizeSession);
}

export function deleteSession(threadId: string): Promise<{ ok: boolean }> {
  return api(`/api/runs/${encodeURIComponent(threadId)}`, { method: 'DELETE' });
}

export function retryRun(threadId: string): Promise<ResearchSession> {
  return api<ResearchSession>(`/api/runs/${encodeURIComponent(threadId)}/retry`, { method: 'POST' }).then(normalizeSession);
}

// ---------------- streaming runs (SSE over POST) ----------------

export interface RunStreamHandlers {
  onStarted?: (threadId: string) => void;
  onActivity?: (step: AgentTimelineStep) => void;
  onSession?: (session: ResearchSession) => void;
  onError?: (message: string) => void;
}

interface ActivityEvent {
  id: string;
  node: string;
  message: string;
  tool?: string;
  status?: string;
  detail?: string;
  ts?: string;
  data?: Record<string, unknown>;
}

function activityToStep(a: ActivityEvent): AgentTimelineStep {
  return {
    id: a.id,
    label: a.message,
    detail: a.detail,
    node: a.node,
    tool: (a.tool as AgentTimelineStep['tool']) ?? 'LangGraph',
    status: a.status === 'failed' ? 'failed' : a.status === 'running' ? 'running' : 'completed',
    timestamp: (a.ts ?? '').slice(11, 16),
    data: a.data,
  };
}

async function streamRun(path: string, body: unknown, handlers: RunStreamHandlers): Promise<ResearchSession | null> {
  const res = await fetch(apiUrl(path), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    body: JSON.stringify(body ?? {}),
  });
  if (!res.ok || !res.body) {
    const data = safeJson(await res.text());
    throw new Error((data && (data.detail || data.error)) || `${res.status} ${res.statusText}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let final: ResearchSession | null = null;

  const dispatch = (block: string) => {
    let event = 'message';
    const dataLines: string[] = [];
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
    }
    if (!dataLines.length) return; // keep-alive comment
    const data = safeJson(dataLines.join('\n'));
    switch (event) {
      case 'started':
        handlers.onStarted?.(data.threadId);
        break;
      case 'activity':
        handlers.onActivity?.(activityToStep(data as ActivityEvent));
        break;
      case 'session':
        final = normalizeSession(data as ResearchSession);
        handlers.onSession?.(final);
        break;
      case 'error':
        handlers.onError?.(data.message ?? 'Agent error');
        break;
    }
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
    let idx: number;
    while ((idx = buffer.indexOf('\n\n')) >= 0) {
      dispatch(buffer.slice(0, idx));
      buffer = buffer.slice(idx + 2);
    }
  }
  if (buffer.trim()) dispatch(buffer);
  return final;
}

export interface StartRunPayload {
  clientId: string;
  requirements: ResearchRequirements;
  rawRequest?: string;
  requirePlanApproval?: boolean;
  requireReview?: boolean;
}

export function startRunStream(payload: StartRunPayload, handlers: RunStreamHandlers) {
  return streamRun('/api/runs/stream', payload, handlers);
}

export type ResumePayload =
  | { answers: Record<string, string> }
  | { action: 'approve' }
  | { action: 'cancel' }
  | { action: 'edit'; plan: PlanEdits }
  | { action: 'edit'; corrections: BriefCorrections }
  | { action: 'refine'; instruction: string };

export interface BriefCorrections {
  summary?: string;
  suggested_title?: string;
  salary_band?: string;
  add_note?: string;
  outlook?: string;
}

export function resumeRunStream(threadId: string, payload: ResumePayload, handlers: RunStreamHandlers) {
  return streamRun(`/api/runs/${encodeURIComponent(threadId)}/resume/stream`, payload, handlers);
}

// ---------------- assistant ----------------

export interface ChatResponse {
  reply: AgentMessage;
  intent?: 'question' | 'refine';
  refineStarted?: boolean;
  session: ResearchSession;
}

export async function sendChatMessage(threadId: string, message: string): Promise<ChatResponse> {
  const res = await api<ChatResponse>(`/api/runs/${encodeURIComponent(threadId)}/chat`, {
    method: 'POST',
    body: JSON.stringify({ message }),
  });
  return { ...res, session: normalizeSession(res.session) };
}

export interface DraftPlanState {
  roleTitle: string;
  experienceBand: string;
  location: string;
  workMode: string;
  currency: string;
  targetBudgetMin?: number | null;
  targetBudgetMax?: number | null;
  prioritySkills: string[];
  competitors: string[];
  csmNotes?: string;
  readyToRun: boolean;
}

export interface DraftChatResponse {
  reply: string;
  quickReplies: string[];
  draft: DraftPlanState;
}

export function requestDraftPlanChat(payload: {
  client?: ClientAccount;
  messages: { role: 'user' | 'assistant'; content: string }[];
  currentDraft: DraftPlanState | null;
  memories: MemoryItem[];
}): Promise<DraftChatResponse> {
  return api('/api/intake/draft-chat', {
    method: 'POST',
    body: JSON.stringify({
      client: payload.client,
      clientId: payload.client?.id,
      messages: payload.messages,
      currentDraft: payload.currentDraft,
    }),
  });
}

/** Build and download a PDF of the market brief (client-side via jsPDF). */
export async function downloadBriefPdf(
  threadId: string,
  filename: string,
  brief?: MarketBrief | null,
  meta?: { roleTitle?: string; location?: string; clientName?: string }
): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 48;
  const maxW = pageW - margin * 2;
  let y = margin;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageH - margin) {
      doc.addPage();
      y = margin;
    }
  };

  const writeWrapped = (text: string, fontSize: number, style: 'normal' | 'bold' = 'normal', gap = 6) => {
    doc.setFont('helvetica', style);
    doc.setFontSize(fontSize);
    const lines = doc.splitTextToSize(text || '', maxW) as string[];
    const lineH = fontSize * 1.35;
    ensureSpace(lines.length * lineH + gap);
    doc.text(lines, margin, y);
    y += lines.length * lineH + gap;
  };

  const heading = (text: string) => {
    y += 8;
    writeWrapped(text, 13, 'bold', 8);
  };

  const pdfName = filename.toLowerCase().endsWith('.pdf') ? filename : `${filename.replace(/\.md$/i, '')}.pdf`;

  writeWrapped('Talent Market Scout — Market Brief', 16, 'bold', 10);
  const subtitle = [meta?.clientName, meta?.roleTitle, meta?.location].filter(Boolean).join(' · ');
  if (subtitle) writeWrapped(subtitle, 11, 'normal', 14);

  if (brief) {
    writeWrapped(
      `Postings: ${brief.totalPostings} · Employers: ${brief.uniqueEmployers} · Median pay: ${brief.medianPayFormatted} · Outlook: ${brief.outlook}`,
      10,
      'normal',
      12
    );
    heading('Executive summary');
    writeWrapped(brief.executiveSummary || brief.outlookSummary || '', 10);
    heading('Hiring recommendations');
    writeWrapped(`Suggested title: ${brief.recommendations.suggestedTitle}`, 10);
    writeWrapped(`Salary band: ${brief.recommendations.suggestedSalaryRange}`, 10);
    writeWrapped(`Lead skills: ${brief.recommendations.leadSkills || 'n/a'}`, 10);
    writeWrapped(brief.recommendations.sourcingChannel || '', 10);
    for (const note of brief.recommendations.notes ?? []) writeWrapped(`• ${note}`, 10);
    heading('Most requested skills');
    for (const s of brief.topSkills.slice(0, 12)) {
      writeWrapped(`${s.skill}: ${s.percentage}% (${s.postingCount} postings)`, 10, 'normal', 4);
    }
    if (brief.insights?.length) {
      heading('Insights');
      for (const ins of brief.insights.slice(0, 20)) {
        writeWrapped(`[${ins.confidence}] ${ins.text}`, 10, 'normal', 6);
      }
    }
    const rn = brief.runNotes;
    if (rn?.warnings?.length) {
      heading('Run notes');
      for (const w of rn.warnings) writeWrapped(`• ${w}`, 9, 'normal', 4);
    }
  } else {
    const res = await fetch(apiUrl(`/api/runs/${encodeURIComponent(threadId)}/brief.md`));
    if (!res.ok) throw new Error('Brief is not ready yet.');
    const md = await res.text();
    const plain = md
      .replace(/^#{1,6}\s+/gm, '')
      .replace(/\*\*(.*?)\*\*/g, '$1')
      .replace(/^\s*[-*]\s+/gm, '• ')
      .replace(/`([^`]+)`/g, '$1');
    for (const para of plain.split(/\n{2,}/)) {
      const t = para.replace(/\n/g, ' ').trim();
      if (t) writeWrapped(t, 10, 'normal', 10);
    }
  }

  doc.save(pdfName);
}

export function formatTimeStamp(date = new Date()): string {
  return date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
}
