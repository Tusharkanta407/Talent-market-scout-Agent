import type {
  ClientAccount,
  CurrencyCode,
  JobPostingEvidence,
  PostingWorkMode,
  ResearchSession,
  ResearchStatus,
} from '../types/research';
import { briefApproved, hasBrief } from '../types/research';

export interface OverviewMetrics {
  activeClients: number;
  inProgressRuns: number;
  awaitingReview: number;
  completedReports: number;
}

export interface ResearchFilterOptions {
  search: string;
  status: 'all' | ResearchStatus;
  clientId: 'all' | string;
  sortBy: 'updatedAt' | 'roleTitle' | 'clientName' | 'status';
  sortDir: 'asc' | 'desc';
}

export interface EvidenceFilterOptions {
  search: string;
  source: 'all' | string;
  workMode: 'all' | PostingWorkMode;
  salaryDisclosedOnly: boolean;
  relevantOnly: boolean;
  /** Restrict to the postings behind one insight / skill / employer. */
  ids?: string[] | null;
  sortBy: 'postedDaysAgo' | 'salaryMax' | 'company';
  sortDir: 'asc' | 'desc';
}

export function computeOverviewMetrics(clients: ClientAccount[], sessions: ResearchSession[]): OverviewMetrics {
  let inProgressRuns = 0;
  let awaitingReview = 0;
  let completedReports = 0;

  for (const session of sessions) {
    if (session.status === 'running') {
      inProgressRuns += 1;
    } else if (session.status === 'awaiting_input') {
      awaitingReview += 1;
    } else if (session.status === 'completed') {
      completedReports += 1;
      if (hasBrief(session) && !briefApproved(session)) awaitingReview += 1;
    }
  }

  return { activeClients: clients.length, inProgressRuns, awaitingReview, completedReports };
}

export function filterAndSortSessions(
  sessions: ResearchSession[],
  clients: ClientAccount[],
  options: ResearchFilterOptions
): ResearchSession[] {
  const clientMap = new Map(clients.map((c) => [c.id, c.name]));
  const query = options.search.trim().toLowerCase();

  const filtered = sessions.filter((session) => {
    if (options.status !== 'all' && session.status !== options.status) return false;
    if (options.clientId !== 'all' && session.clientId !== options.clientId) return false;
    if (query) {
      const clientName = (clientMap.get(session.clientId) ?? session.clientName ?? '').toLowerCase();
      const skills = (session.requirements.prioritySkills ?? []).join(' ');
      const haystack = `${session.roleTitle} ${session.location} ${clientName} ${skills}`.toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });

  const statusOrder: Record<ResearchStatus, number> = {
    awaiting_input: 0,
    running: 1,
    completed: 2,
    failed: 3,
    cancelled: 4,
  };

  return [...filtered].sort((a, b) => {
    let comparison = 0;
    switch (options.sortBy) {
      case 'roleTitle':
        comparison = a.roleTitle.localeCompare(b.roleTitle);
        break;
      case 'clientName':
        comparison = (clientMap.get(a.clientId) ?? '').localeCompare(clientMap.get(b.clientId) ?? '');
        break;
      case 'status':
        comparison = statusOrder[a.status] - statusOrder[b.status];
        break;
      case 'updatedAt':
      default:
        comparison = new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime();
        break;
    }
    return options.sortDir === 'asc' ? comparison : -comparison;
  });
}

export function filterAndSortEvidence(
  evidence: JobPostingEvidence[],
  options: EvidenceFilterOptions
): JobPostingEvidence[] {
  const query = options.search.trim().toLowerCase();
  const idSet = options.ids?.length ? new Set(options.ids) : null;

  const filtered = evidence.filter((item) => {
    if (idSet && !idSet.has(item.id)) return false;
    if (options.relevantOnly && item.relevant === false) return false;
    if (options.source !== 'all' && !(item.sources ?? [item.source]).includes(options.source)) return false;
    if (options.workMode !== 'all' && item.workMode !== options.workMode) return false;
    if (options.salaryDisclosedOnly && item.salaryMin == null && item.salaryMax == null) return false;
    if (query) {
      const haystack = `${item.title} ${item.company} ${item.location} ${item.skills.join(' ')} ${item.summary}`.toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    let comparison = 0;
    switch (options.sortBy) {
      case 'company':
        comparison = a.company.localeCompare(b.company);
        break;
      case 'salaryMax':
        comparison = (a.salaryMax ?? 0) - (b.salaryMax ?? 0);
        break;
      case 'postedDaysAgo':
      default:
        comparison = (a.postedDaysAgo ?? 9999) - (b.postedDaysAgo ?? 9999);
        break;
    }
    return options.sortDir === 'asc' ? comparison : -comparison;
  });
}

export function computeSalaryPercentiles(values: number[]): { p25: number; median: number; p75: number } {
  const clean = values.filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
  if (clean.length === 0) return { p25: 0, median: 0, p75: 0 };

  const percentile = (p: number) => {
    const idx = (clean.length - 1) * p;
    const low = Math.floor(idx);
    const high = Math.ceil(idx);
    if (low === high) return clean[low];
    return clean[low] + (clean[high] - clean[low]) * (idx - low);
  };

  return {
    p25: Math.round(percentile(0.25) * 10) / 10,
    median: Math.round(percentile(0.5) * 10) / 10,
    p75: Math.round(percentile(0.75) * 10) / 10,
  };
}

/** Amounts are in LPA for INR and thousands for other currencies (same units as the backend DTOs). */
export function formatCompensation(amount: number, currency: CurrencyCode): string {
  if (!Number.isFinite(amount) || amount <= 0) return 'Undisclosed';
  switch (currency) {
    case 'INR':
      return `₹${Number.isInteger(amount) ? amount : amount.toFixed(1)} LPA`;
    case 'USD':
      return `$${Math.round(amount)}k`;
    case 'EUR':
      return `€${Math.round(amount)}k`;
    case 'GBP':
      return `£${Math.round(amount)}k`;
    case 'SGD':
      return `S$${Math.round(amount)}k`;
    default:
      return `${Math.round(amount)}k`;
  }
}

export function formatRelativeDate(isoDate: string, nowMs = Date.now()): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';
  const diffMs = Math.max(0, nowMs - date.getTime());
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function briefFilename(session: ResearchSession, clientName: string): string {
  const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  return `talentscout-${slug(clientName)}-${slug(session.roleTitle)}-${slug(session.location)}.pdf`;
}

export function parseCommaList(input: string): string[] {
  return input
    .split(',')
    .map((item) => item.trim())
    .filter((item, index, arr) => item.length > 0 && arr.indexOf(item) === index);
}
