import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowUpDown,
  Plus,
  Search,
} from 'lucide-react';
import type {
  AppRoute,
  ClientAccount,
  ResearchSession,
  ResearchStatus,
} from '../../types/research';
import { briefApproved, hasBrief } from '../../types/research';
import {
  computeOverviewMetrics,
  filterAndSortSessions,
  formatRelativeDate,
  type ResearchFilterOptions,
} from '../../lib/researchLogic';
import { Button, Input, Select, StatusText } from '../ui/primitives';
import { cn } from '../../lib/utils';

interface WorkspaceOverviewViewProps {
  mode: 'overview' | 'all-research';
  userName: string;
  clients: ClientAccount[];
  sessions: ResearchSession[];
  onNavigate: (route: AppRoute) => void;
  onOpenCreateClient: () => void;
}

const STATUS_TABS: { value: 'all' | ResearchStatus; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'awaiting_input', label: 'Awaiting input' },
  { value: 'running', label: 'Running' },
  { value: 'completed', label: 'Completed' },
  { value: 'failed', label: 'Failed' },
];

export function WorkspaceOverviewView({
  mode,
  userName,
  clients,
  sessions,
  onNavigate,
  onOpenCreateClient,
}: WorkspaceOverviewViewProps) {
  const [filters, setFilters] = useState<ResearchFilterOptions>({
    search: '',
    status: 'all',
    clientId: 'all',
    sortBy: 'updatedAt',
    sortDir: 'desc',
  });

  const metrics = useMemo(() => computeOverviewMetrics(clients, sessions), [clients, sessions]);
  const clientMap = useMemo(() => new Map(clients.map((c) => [c.id, c])), [clients]);
  const filteredSessions = useMemo(
    () => filterAndSortSessions(sessions, clients, filters),
    [sessions, clients, filters]
  );

  const firstName = userName.split(' ')[0] || 'there';

  const toggleSort = (field: ResearchFilterOptions['sortBy']) => {
    setFilters((prev) => ({
      ...prev,
      sortBy: field,
      sortDir: prev.sortBy === field && prev.sortDir === 'desc' ? 'asc' : 'desc',
    }));
  };

  return (
    <div className="max-w-[1080px] mx-auto px-5 sm:px-8 py-6 sm:py-8 space-y-7">
      {/* Header row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#101828] dark:text-[#F5F7FA]">
            {mode === 'overview' ? `Welcome back, ${firstName}` : 'All research'}
          </h1>
          <p className="mt-1 text-sm text-[#475467] dark:text-[#8E96A8]">
            {mode === 'overview'
              ? 'Monitor active market intelligence runs, review pending briefs, and manage enterprise accounts.'
              : 'Search, filter, and inspect every talent market research session across your accounts.'}
          </p>
        </div>

        <Button
          variant="primary"
          onClick={() => onNavigate({ view: 'new-research' })}
        >
          <Plus className="h-4 w-4" />
          <span>New research</span>
        </Button>
      </div>

      {/* Overview KPI strip */}
      {mode === 'overview' && (
        <section aria-label="Workspace metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="rounded-xl border border-[#E4E7EC] dark:border-[#1F2430] bg-white dark:bg-[#0E1016] p-4">
            <p className="text-xs text-[#667085] dark:text-[#858D9F]">Active client accounts</p>
            <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#101828] dark:text-[#F5F7FA]">
              {metrics.activeClients}
            </p>
            <p className="mt-1 text-[11.5px] text-[#667085] dark:text-[#6E7687]">
              Enterprise accounts configured
            </p>
          </div>

          <div className="rounded-xl border border-[#E4E7EC] dark:border-[#1F2430] bg-white dark:bg-[#0E1016] p-4">
            <p className="text-xs text-[#667085] dark:text-[#858D9F]">Runs in progress</p>
            <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#101828] dark:text-[#F5F7FA]">
              {metrics.inProgressRuns}
            </p>
            <p className="mt-1 text-[11.5px] text-[#667085] dark:text-[#6E7687]">
              Live Adzuna, JSearch &amp; Google Jobs sweeps
            </p>
          </div>

          <div className="rounded-xl border border-[#E4E7EC] dark:border-[#1F2430] bg-white dark:bg-[#0E1016] p-4">
            <p className="text-xs text-[#667085] dark:text-[#858D9F]">Awaiting human review</p>
            <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-amber-700 dark:text-amber-400">
              {metrics.awaitingReview}
            </p>
            <p className="mt-1 text-[11.5px] text-[#667085] dark:text-[#6E7687]">
              Plans or briefs pending approval
            </p>
          </div>

          <div className="rounded-xl border border-[#E4E7EC] dark:border-[#1F2430] bg-white dark:bg-[#0E1016] p-4">
            <p className="text-xs text-[#667085] dark:text-[#858D9F]">Completed reports</p>
            <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-[#101828] dark:text-[#F5F7FA]">
              {metrics.completedReports}
            </p>
            <p className="mt-1 text-[11.5px] text-[#667085] dark:text-[#6E7687]">
              Evidence-backed market briefs
            </p>
          </div>
        </section>
      )}

      {/* Active client accounts quick strip on Overview */}
      {mode === 'overview' && (
        <section aria-label="Active client accounts" className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#101828] dark:text-[#ECEEF2]">
              Active client accounts
            </h2>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onOpenCreateClient}
                className="text-xs font-medium text-[#4668D6] dark:text-[#7898F0] hover:underline cursor-pointer"
              >
                + Add client
              </button>
              <button
                type="button"
                onClick={() => onNavigate({ view: 'clients' })}
                className="text-xs text-[#667085] hover:text-[#101828] dark:text-[#8E96A8] dark:hover:text-[#F1F3F7] cursor-pointer"
              >
                View all
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {clients.slice(0, 6).map((client) => {
              const count = sessions.filter((s) => s.clientId === client.id).length;
              const pending = sessions.filter(
                (s) =>
                  s.clientId === client.id &&
                  (s.status === 'awaiting_input' || (hasBrief(s) && !briefApproved(s)))
              ).length;

              return (
                <button
                  key={client.id}
                  type="button"
                  onClick={() => onNavigate({ view: 'client-detail', clientId: client.id })}
                  className="text-left rounded-xl border border-[#E4E7EC] dark:border-[#1F2430] bg-white dark:bg-[#0E1016] hover:border-[#B9C4D8] dark:hover:border-[#323B4F] p-4 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#101828] dark:text-[#F5F7FA] truncate">
                      {client.name}
                    </span>
                    <span className="text-xs font-mono tabular-nums text-[#667085] dark:text-[#858D9F]">
                      {client.preferredCurrency}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#667085] dark:text-[#8E96A8] truncate">
                    {client.industry} · {client.defaultWorkMode}
                  </p>
                  <div className="mt-3 pt-2.5 border-t border-[#F0F2F5] dark:border-[#1A1E29] flex items-center justify-between text-xs text-[#475467] dark:text-[#98A1B2]">
                    <span className="tabular-nums">
                      {count} {count === 1 ? 'session' : 'sessions'}
                    </span>
                    {pending > 0 ? (
                      <span className="text-amber-700 dark:text-amber-400 font-medium tabular-nums">
                        {pending} pending review
                      </span>
                    ) : (
                      <span className="text-[#667085] dark:text-[#6E7687]">Up to date</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Research Table Section */}
      <section aria-label="Research sessions" className="space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-[#101828] dark:text-[#ECEEF2]">
            {mode === 'overview' ? 'Recent research' : `Research directory (${filteredSessions.length})`}
          </h2>

          {/* Filter controls */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-56">
              <Search
                className="h-3.5 w-3.5 text-[#98A2B3] dark:text-[#667085] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <Input
                value={filters.search}
                onChange={(e) => setFilters((prev) => ({ ...prev, search: e.target.value }))}
                placeholder="Search role, client, city..."
                aria-label="Search research sessions"
                className="pl-8 h-8 text-xs"
              />
            </div>

            <Select
              aria-label="Filter by client"
              value={filters.clientId}
              onChange={(e) => setFilters((prev) => ({ ...prev, clientId: e.target.value }))}
              className="w-auto h-8 text-xs pr-7"
            >
              <option value="all">All clients</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {/* Status segmented filter */}
        <div
          role="tablist"
          aria-label="Filter research by status"
          className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#F1F3F6] dark:bg-[#12151D] border border-[#E4E7EC] dark:border-[#1F2430]"
        >
          {STATUS_TABS.map((tab) => {
            const active = filters.status === tab.value;
            return (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilters((prev) => ({ ...prev, status: tab.value }))}
                className={cn(
                  'px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer',
                  active
                    ? 'bg-white dark:bg-[#1D2230] text-[#101828] dark:text-[#F5F7FA] shadow-xs'
                    : 'text-[#667085] hover:text-[#101828] dark:text-[#8E96A8] dark:hover:text-[#ECEEF2]'
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Data Table */}
        <div className="rounded-xl border border-[#E4E7EC] dark:border-[#1F2430] bg-white dark:bg-[#0E1016] overflow-x-auto">
          {filteredSessions.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <p className="text-sm font-medium text-[#101828] dark:text-[#ECEEF2]">
                No matching research sessions
              </p>
              <p className="text-xs text-[#667085] dark:text-[#858D9F]">
                Clear your search or status filter, or launch a new market intelligence run.
              </p>
              <div className="flex items-center justify-center gap-2 pt-1">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setFilters({
                      search: '',
                      status: 'all',
                      clientId: 'all',
                      sortBy: 'updatedAt',
                      sortDir: 'desc',
                    })
                  }
                >
                  Reset filters
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => onNavigate({ view: 'new-research' })}
                >
                  New research
                </Button>
              </div>
            </div>
          ) : (
            <table className="w-full text-left border-collapse min-w-[680px]">
              <thead>
                <tr className="border-b border-[#E4E7EC] dark:border-[#1F2430] text-[11.5px] font-medium text-[#667085] dark:text-[#788092] whitespace-nowrap">
                  <th className="py-2.5 px-4 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort('clientName')}
                      className="inline-flex items-center gap-1 whitespace-nowrap hover:text-[#101828] dark:hover:text-[#ECEEF2] cursor-pointer"
                    >
                      <span>Client</span>
                      <ArrowUpDown className="h-3 w-3 opacity-60 shrink-0" />
                    </button>
                  </th>
                  <th className="py-2.5 px-4 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort('roleTitle')}
                      className="inline-flex items-center gap-1 whitespace-nowrap hover:text-[#101828] dark:hover:text-[#ECEEF2] cursor-pointer"
                    >
                      <span>Role</span>
                      <ArrowUpDown className="h-3 w-3 opacity-60 shrink-0" />
                    </button>
                  </th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Location</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort('status')}
                      className="inline-flex items-center gap-1 whitespace-nowrap hover:text-[#101828] dark:hover:text-[#ECEEF2] cursor-pointer"
                    >
                      <span>Status</span>
                      <ArrowUpDown className="h-3 w-3 opacity-60 shrink-0" />
                    </button>
                  </th>
                  <th className="py-2.5 px-4 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort('updatedAt')}
                      className="inline-flex items-center gap-1 whitespace-nowrap hover:text-[#101828] dark:hover:text-[#ECEEF2] cursor-pointer"
                    >
                      <span>Last updated</span>
                      <ArrowUpDown className="h-3 w-3 opacity-60 shrink-0" />
                    </button>
                  </th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F2F5] dark:divide-[#191D27] text-[13px]">
                {filteredSessions.map((session) => {
                  const client = clientMap.get(session.clientId);
                  return (
                    <tr
                      key={session.id}
                      className="hover:bg-[#F8FAFC] dark:hover:bg-[#131722] transition-colors"
                    >
                      <td className="py-3 px-4 font-medium text-[#101828] dark:text-[#ECEEF2] whitespace-nowrap">
                        {client?.name ?? 'Unknown'}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#101828] dark:text-[#F5F7FA]">
                          {session.roleTitle}
                        </div>
                        <div className="text-[11.5px] text-[#667085] dark:text-[#788092]">
                          {[session.requirements.experienceBand, session.requirements.workMode]
                            .filter(Boolean)
                            .join(' · ')}
                          {hasBrief(session) && !briefApproved(session) ? ' · Unapproved brief' : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-[#475467] dark:text-[#A1A9B8] whitespace-nowrap">
                        {session.location}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusText status={session.status} />
                      </td>
                      <td className="py-3 px-4 font-mono text-xs tabular-nums text-[#667085] dark:text-[#858D9F] whitespace-nowrap">
                        {formatRelativeDate(session.updatedAt)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() =>
                            onNavigate({
                              view: 'research',
                              sessionId: session.id,
                              tab: hasBrief(session) ? 'brief' : 'overview',
                            })
                          }
                          aria-label={`Open research for ${client?.name ?? 'client'} ${session.roleTitle}`}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#4668D6] dark:text-[#7898F0] hover:underline cursor-pointer"
                        >
                          <span>Open research</span>
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
