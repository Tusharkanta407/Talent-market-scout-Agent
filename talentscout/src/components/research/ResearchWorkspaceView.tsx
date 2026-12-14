import React from 'react';
import { AlertCircle, Loader2, RefreshCw } from 'lucide-react';
import type { ClientAccount, CurrencyCode, ResearchSession } from '../../types/research';
import type { ResumePayload } from '../../services/researchApi';
import { formatCompensation } from '../../lib/researchLogic';
import { Button } from '../ui/primitives';
import { MarketBriefTab } from './MarketBriefTab';
import { EvidenceExplorerTab, type EvidenceFocus } from './EvidenceExplorerTab';
import { SearchPlanTab } from './SearchPlanTab';
import { HitlActionCard } from './HitlActionCard';
import { cn } from '../../lib/utils';

export type ResearchTab = 'overview' | 'brief' | 'evidence' | 'search-plan';

interface ResearchWorkspaceViewProps {
  session: ResearchSession;
  client: ClientAccount | null;
  activeTab: ResearchTab;
  isDark: boolean;
  isBusy: boolean;
  evidenceFocus: EvidenceFocus | null;
  onChangeTab: (tab: ResearchTab) => void;
  onResume: (sessionId: string, payload: ResumePayload) => void;
  onRetry: (sessionId: string) => void;
  onExportMarkdown: (session: ResearchSession) => void;
  onShowEvidence: (focus: EvidenceFocus | null) => void;
}

const TABS: { id: ResearchTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'brief', label: 'Brief' },
  { id: 'evidence', label: 'Evidence' },
  { id: 'search-plan', label: 'Search plan' },
];

function StatusPanel({ session, isBusy, onRetry, onChangeTab }: { session: ResearchSession; isBusy: boolean; onRetry: () => void; onChangeTab: (t: ResearchTab) => void }) {
  if (session.status === 'failed') {
    return (
      <section className="rounded-xl border border-red-300/80 dark:border-red-500/35 bg-red-50/60 dark:bg-red-950/20 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-2.5">
          <AlertCircle className="h-4 w-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-sm font-semibold text-red-900 dark:text-red-300">Run interrupted</h2>
            <p className="text-xs text-red-800 dark:text-red-300/85 mt-0.5 leading-relaxed">{session.errorMessage}</p>
            <p className="text-[11.5px] text-red-800/80 dark:text-red-300/70 mt-1">Progress is checkpointed; retry continues from the last completed step.</p>
          </div>
        </div>
        <Button variant="outline" size="sm" disabled={isBusy} onClick={onRetry}>
          <RefreshCw className={cn('h-3.5 w-3.5', isBusy && 'animate-spin')} />
          <span>Retry from checkpoint</span>
        </Button>
      </section>
    );
  }
  if (session.status === 'running') {
    const last = [...session.timeline].reverse().find((s) => s.status !== 'running');
    return (
      <section className="rounded-xl border border-[#E4E7EC] dark:border-[#1F2430] bg-white dark:bg-[#0E1016] p-5 space-y-2">
        <div className="flex items-center gap-2.5 text-[#101828] dark:text-[#F5F7FA]">
          <Loader2 className="h-4 w-4 animate-spin text-[#5E81E8]" />
          <h2 className="text-sm font-semibold">Agent is working</h2>
        </div>
        <p className="text-xs text-[#667085] dark:text-[#8E96A8] leading-relaxed">
          {(last?.label ?? 'Starting').replace(/[.…]+$/, '')}. Follow each step live in the Agent workspace panel.
        </p>
      </section>
    );
  }
  if (session.status === 'cancelled') {
    return (
      <section className="rounded-xl border border-[#E4E7EC] dark:border-[#1F2430] bg-white dark:bg-[#0E1016] p-5 text-xs text-[#667085] dark:text-[#8E96A8]">
        This run was cancelled at the plan approval step. Start a new research run to try a different scope.
      </section>
    );
  }
  if (session.status === 'awaiting_input' && session.pendingInterrupt?.type === 'brief_review') {
    return (
      <section className="rounded-xl border border-amber-300/70 dark:border-amber-500/35 bg-amber-50/50 dark:bg-amber-950/15 p-5 flex items-center justify-between gap-3">
        <p className="text-xs text-amber-900 dark:text-amber-300">The brief is ready for your review.</p>
        <Button variant="primary" size="sm" onClick={() => onChangeTab('brief')}>
          Open brief
        </Button>
      </section>
    );
  }
  return null;
}

export function ResearchWorkspaceView({
  session,
  activeTab,
  isDark,
  isBusy,
  evidenceFocus,
  onChangeTab,
  onResume,
  onRetry,
  onExportMarkdown,
  onShowEvidence,
}: ResearchWorkspaceViewProps) {
  const req = session.requirements;
  const ccy = (req.currency ?? 'INR') as CurrencyCode;
  const budgetText =
    req.targetBudgetMin || req.targetBudgetMax
      ? `${req.targetBudgetMin ? formatCompensation(req.targetBudgetMin, ccy) : 'Open'} – ${req.targetBudgetMax ? formatCompensation(req.targetBudgetMax, ccy) : 'Open'}`
      : 'Market benchmark requested';
  const resume = (payload: ResumePayload) => onResume(session.id, payload);
  const canApprove = session.status === 'awaiting_input' && session.pendingInterrupt?.type === 'brief_review';
  const decisions = session.answeredClarifications;

  if (!session.loaded) {
    return (
      <div className="max-w-[760px] mx-auto px-5 sm:px-8 py-10 flex items-center gap-2 text-sm text-[#667085]">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading research...
      </div>
    );
  }

  return (
    <div className="max-w-[760px] mx-auto px-5 sm:px-8 py-6 space-y-6">
      <div>
        <h1 className="text-[26px] font-semibold tracking-tight text-[#101828] dark:text-white leading-tight">Market research</h1>
        <p className="mt-1.5 text-[14px] text-[#667085] dark:text-[#8E95A5]">
          {session.roleTitle} · {session.location}
        </p>
      </div>

      <div role="tablist" aria-label="Research workspace sections" className="flex items-center gap-8 sm:gap-12 border-b border-[#E4E7EC] dark:border-[#1E212B] overflow-x-auto">
        {TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onChangeTab(tab.id)}
              className={cn(
                'pb-2.5 text-[14px] font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer -mb-px',
                isActive
                  ? 'border-[#4668D6] dark:border-white text-[#101828] dark:text-white font-semibold'
                  : 'border-transparent text-[#667085] hover:text-[#101828] dark:text-[#A1A8B8] dark:hover:text-white'
              )}
            >
              {tab.label}
              {tab.id === 'evidence' && session.evidence.length > 0 && (
                <span className="ml-1.5 text-[11px] font-mono text-[#98A2B3]">{session.evidence.length}</span>
              )}
            </button>
          );
        })}
      </div>

      {activeTab === 'brief' &&
        (session.brief ? (
          <MarketBriefTab
            brief={session.brief}
            isDark={isDark}
            canApprove={canApprove}
            isBusy={isBusy}
            onApproveBrief={() => resume({ action: 'approve' })}
            onExportMarkdown={() => onExportMarkdown(session)}
            onShowEvidence={(label, ids) => {
              onShowEvidence({ label, ids });
              onChangeTab('evidence');
            }}
          />
        ) : (
          <div className="space-y-4">
            <StatusPanel session={session} isBusy={isBusy} onRetry={() => onRetry(session.id)} onChangeTab={onChangeTab} />
            {session.status === 'awaiting_input' && (
              <div className="rounded-xl border border-[#E4E7EC] dark:border-[#1F2430] bg-white dark:bg-[#0E1016] p-6 space-y-3">
                <h2 className="text-sm font-semibold text-[#101828] dark:text-[#F5F7FA]">Waiting for you</h2>
                <p className="text-xs text-[#667085] dark:text-[#8E96A8]">
                  Answer the agent's questions or approve the search plan (Overview tab or the Agent workspace) to generate the brief.
                </p>
                <Button variant="outline" size="sm" onClick={() => onChangeTab('overview')}>
                  Go to overview
                </Button>
              </div>
            )}
          </div>
        ))}

      {activeTab === 'evidence' && (
        <EvidenceExplorerTab evidence={session.evidence} focus={evidenceFocus} onClearFocus={() => onShowEvidence(null)} />
      )}

      {activeTab === 'search-plan' && <SearchPlanTab session={session} isBusy={isBusy} onResume={resume} />}

      {activeTab === 'overview' && (
        <div className="space-y-5">
          <HitlActionCard session={session} isBusy={isBusy} onResume={resume} />
          <StatusPanel session={session} isBusy={isBusy} onRetry={() => onRetry(session.id)} onChangeTab={onChangeTab} />

          <section className="rounded-xl border border-[#E4E7EC] dark:border-[#1F2430] bg-white dark:bg-[#0E1016] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#101828] dark:text-[#F5F7FA]">Hiring requirement</h2>
              {req.urgency && <span className="text-xs text-[#667085] dark:text-[#788092]">{req.urgency}</span>}
            </div>
            <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
              <div>
                <dt className="text-[#667085] dark:text-[#788092]">Role title</dt>
                <dd className="mt-1 font-medium text-[#101828] dark:text-[#ECEEF2]">{session.roleTitle || req.roleTitle}</dd>
              </div>
              <div>
                <dt className="text-[#667085] dark:text-[#788092]">Experience</dt>
                <dd className="mt-1 font-medium text-[#101828] dark:text-[#ECEEF2]">{req.experienceBand || 'Any'}</dd>
              </div>
              <div>
                <dt className="text-[#667085] dark:text-[#788092]">Location &amp; work mode</dt>
                <dd className="mt-1 font-medium text-[#101828] dark:text-[#ECEEF2]">
                  {session.location || req.location} {req.workMode ? `· ${req.workMode}` : ''}
                </dd>
              </div>
              <div>
                <dt className="text-[#667085] dark:text-[#788092]">Target compensation</dt>
                <dd className="mt-1 font-mono tabular-nums font-medium text-[#101828] dark:text-[#ECEEF2]">{budgetText}</dd>
              </div>
              <div>
                <dt className="text-[#667085] dark:text-[#788092]">Priority skills</dt>
                <dd className="mt-1 font-medium text-[#101828] dark:text-[#ECEEF2]">{(req.prioritySkills ?? []).join(', ') || '—'}</dd>
              </div>
              <div>
                <dt className="text-[#667085] dark:text-[#788092]">Benchmark competitors</dt>
                <dd className="mt-1 font-medium text-[#101828] dark:text-[#ECEEF2]">
                  {(session.searchPlan?.competitorFocus ?? req.competitors ?? []).join(', ') || 'None'}
                </dd>
              </div>
            </dl>
            {req.csmNotes && (
              <div className="pt-3.5 border-t border-[#F0F2F5] dark:border-[#1A1E29]">
                <p className="text-[11.5px] text-[#667085] dark:text-[#788092]">CSM notes</p>
                <p className="mt-1 text-[13px] text-[#344054] dark:text-[#C4CBD8] leading-relaxed">{req.csmNotes}</p>
              </div>
            )}
          </section>

          {(decisions.length > 0 || session.assumptions.length > 0) && (
            <section className="rounded-xl border border-[#E4E7EC] dark:border-[#1F2430] bg-white dark:bg-[#0E1016] p-5 space-y-3">
              <h2 className="text-sm font-semibold text-[#101828] dark:text-[#F5F7FA]">Clarifications and assumptions</h2>
              <div className="divide-y divide-[#F0F2F5] dark:divide-[#1A1E29]">
                {decisions.map((item) => (
                  <div key={item.id} className="py-2.5 flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 text-xs">
                    <span className="text-[#475467] dark:text-[#A1A9B8]">{item.question}</span>
                    <span className="font-medium text-[#101828] dark:text-[#F5F7FA] shrink-0">{item.selectedAnswer || '(no answer)'}</span>
                  </div>
                ))}
                {session.assumptions.map((a, i) => (
                  <p key={i} className="py-2.5 text-xs text-[#475467] dark:text-[#A1A9B8]">
                    Assumed: {a}
                  </p>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
