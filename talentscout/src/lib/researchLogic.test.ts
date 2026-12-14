import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeOverviewMetrics,
  computeSalaryPercentiles,
  filterAndSortEvidence,
  filterAndSortSessions,
  formatCompensation,
  parseCommaList,
  type EvidenceFilterOptions,
} from './researchLogic';
import type { ClientAccount, JobPostingEvidence, ResearchSession } from '../types/research';

const client = (id: string, name: string): ClientAccount => ({
  id, name, industry: '', description: '', preferredLocations: [], preferredCurrency: 'INR',
  defaultWorkMode: 'Hybrid', knownCompetitors: [], researchPreferences: '', createdAt: '', updatedAt: '',
});

const session = (id: string, clientId: string, status: ResearchSession['status'], role: string, approved?: boolean): ResearchSession => ({
  id, threadId: id, clientId, shortTitle: role, roleTitle: role, location: 'Bangalore', status,
  createdAt: '2026-12-01T00:00:00Z', updatedAt: `2026-12-0${id.length % 9 + 1}T00:00:00Z`,
  requirements: { prioritySkills: ['Python'] }, pendingInterrupt: null, timeline: [], clarifications: [],
  answeredClarifications: [], assumptions: [], searchPlan: null, brief: null, evidence: [], messages: [],
  fetchErrors: [], broadenHistory: [], loaded: false,
  briefSummary: approved === undefined ? null : { outlook: 'Competitive', approved },
});

const posting = (id: string, source: string, salaryMax: number | null, workMode: JobPostingEvidence['workMode'], relevant = true): JobPostingEvidence => ({
  id, title: 'Data Analyst', company: `Co ${id}`, location: 'Bangalore', workMode, source, sources: [source],
  postedDaysAgo: Number(id.replace(/\D/g, '')) || null, salaryMin: salaryMax ? salaryMax - 2 : null, salaryMax,
  salaryDisplay: '', currency: 'INR', experienceYears: '', skills: ['SQL', 'Python'], summary: '', sourceUrl: '',
  dedupeClusterSize: 1, relevant,
});

const clients = [client('c-ola', 'Ola'), client('c-amz', 'Amazon')];
const sessions = [
  session('a', 'c-ola', 'completed', 'Backend Engineer', false),
  session('bb', 'c-ola', 'completed', 'Data Analyst', true),
  session('ccc', 'c-amz', 'awaiting_input', 'SDE'),
  session('dddd', 'c-amz', 'running', 'ML Engineer'),
];

const baseFilters: EvidenceFilterOptions = {
  search: '', source: 'all', workMode: 'all', salaryDisclosedOnly: false, relevantOnly: false,
  sortBy: 'postedDaysAgo', sortDir: 'asc',
};

test('computeOverviewMetrics counts running, awaiting review (incl. unapproved briefs) and completed', () => {
  const m = computeOverviewMetrics(clients, sessions);
  assert.deepEqual(m, { activeClients: 2, inProgressRuns: 1, awaitingReview: 2, completedReports: 2 });
});

test('filterAndSortSessions filters by status, client and search, sorts by client name', () => {
  const ola = filterAndSortSessions(sessions, clients, { search: 'backend', status: 'completed', clientId: 'c-ola', sortBy: 'roleTitle', sortDir: 'asc' });
  assert.deepEqual(ola.map((s) => s.id), ['a']);
  const byClient = filterAndSortSessions(sessions, clients, { search: '', status: 'all', clientId: 'all', sortBy: 'clientName', sortDir: 'asc' });
  assert.equal(byClient[0].clientId, 'c-amz');
});

test('filterAndSortEvidence filters by source (any merged source), work mode, salary, relevance and ids', () => {
  const ev = [
    posting('p1', 'Adzuna', 12, 'Hybrid'),
    { ...posting('p2', 'SerpApi', null, 'Onsite'), sources: ['SerpApi', 'JSearch'] },
    posting('p3', 'JSearch', 20, 'Unspecified', false),
  ];
  assert.deepEqual(filterAndSortEvidence(ev, { ...baseFilters, source: 'JSearch' }).map((e) => e.id), ['p2', 'p3']);
  assert.deepEqual(filterAndSortEvidence(ev, { ...baseFilters, salaryDisclosedOnly: true, sortBy: 'salaryMax', sortDir: 'desc' }).map((e) => e.id), ['p3', 'p1']);
  assert.deepEqual(filterAndSortEvidence(ev, { ...baseFilters, relevantOnly: true }).map((e) => e.id), ['p1', 'p2']);
  assert.deepEqual(filterAndSortEvidence(ev, { ...baseFilters, ids: ['p3'] }).map((e) => e.id), ['p3']);
});

test('computeSalaryPercentiles computes P25, median, and P75 correctly', () => {
  assert.deepEqual(computeSalaryPercentiles([8, 10, 12, 14, 16]), { p25: 10, median: 12, p75: 14 });
  assert.deepEqual(computeSalaryPercentiles([]), { p25: 0, median: 0, p75: 0 });
});

test('formatCompensation formats each supported currency cleanly', () => {
  assert.equal(formatCompensation(10, 'INR'), '₹10 LPA');
  assert.equal(formatCompensation(14.5, 'INR'), '₹14.5 LPA');
  assert.equal(formatCompensation(165, 'USD'), '$165k');
  assert.equal(formatCompensation(0, 'USD'), 'Undisclosed');
});

test('parseCommaList trims whitespace and deduplicates entries', () => {
  assert.deepEqual(parseCommaList(' Python, SQL , Python, , Docker '), ['Python', 'SQL', 'Docker']);
});
