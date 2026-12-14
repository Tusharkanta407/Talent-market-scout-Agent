import React from 'react';
import type { ResearchSession } from '../../types/research';
import type { ResumePayload } from '../../services/researchApi';
import { HitlActionCard } from './HitlActionCard';

interface SearchPlanTabProps {
  session: ResearchSession;
  isBusy: boolean;
  onResume: (payload: ResumePayload) => void;
}

function QueryList({ title, queries }: { title: string; queries: string[] }) {
  if (!queries.length) return null;
  return (
    <section className="rounded-xl border border-[#E4E7EC] dark:border-[#1F2430] bg-white dark:bg-[#0E1016] p-5 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-[#101828] dark:text-[#ECEEF2]">{title}</h3>
        <span className="text-xs font-mono tabular-nums text-[#667085] dark:text-[#788092]">{queries.length} queries</span>
      </div>
      <ul className="divide-y divide-[#F0F2F5] dark:divide-[#1A1E29]">
        {queries.map((q, idx) => (
          <li key={`${q}-${idx}`} className="py-2">
            <code className="text-xs font-mono text-[#1D2939] dark:text-[#D5DBE6] break-all">{q}</code>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function SearchPlanTab({ session, isBusy, onResume }: SearchPlanTabProps) {
  const plan = session.searchPlan;
  const awaitingApproval = session.status === 'awaiting_input' && session.pendingInterrupt?.type === 'plan_approval';

  if (!plan) {
    return (
      <div className="rounded-xl border border-[#E4E7EC] dark:border-[#1F2430] bg-white dark:bg-[#0E1016] p-8 text-center text-xs text-[#667085] dark:text-[#858D9F]">
        {session.status === 'awaiting_input'
          ? 'The agent will draft a search plan once your clarifying questions are answered.'
          : 'No search plan yet.'}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {awaitingApproval && <HitlActionCard session={session} isBusy={isBusy} onResume={onResume} />}

      <section className="rounded-xl border border-[#E4E7EC] dark:border-[#1F2430] bg-white dark:bg-[#0E1016] p-5">
        <div className="pb-4 border-b border-[#F0F2F5] dark:border-[#1A1E29]">
          <h2 className="text-sm font-semibold text-[#101828] dark:text-[#F5F7FA]">
            Search plan {plan.approved ? '(approved)' : '(awaiting approval)'}
          </h2>
          {plan.rationale && <p className="text-xs text-[#667085] dark:text-[#858D9F] mt-0.5">{plan.rationale}</p>}
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 text-xs">
          <div>
            <dt className="text-[#667085] dark:text-[#788092]">Location</dt>
            <dd className="mt-1 font-medium text-[#101828] dark:text-[#ECEEF2]">
              {plan.location} ({plan.countryCode.toUpperCase()})
            </dd>
          </div>
          <div>
            <dt className="text-[#667085] dark:text-[#788092]">Experience filter</dt>
            <dd className="mt-1 font-medium text-[#101828] dark:text-[#ECEEF2]">{plan.experienceFilter}</dd>
          </div>
          <div>
            <dt className="text-[#667085] dark:text-[#788092]">Posted within / target</dt>
            <dd className="mt-1 font-mono tabular-nums font-medium text-[#101828] dark:text-[#ECEEF2]">
              {plan.maxDaysOld} days · ~{plan.targetPostings} postings (min {plan.minPostings})
            </dd>
          </div>
        </dl>

        <div className="mt-4 pt-4 border-t border-[#F0F2F5] dark:border-[#1A1E29] space-y-1 text-xs text-[#667085] dark:text-[#788092]">
          <p>
            <span className="font-medium text-[#344054] dark:text-[#C4CBD8]">Job titles: </span>
            {plan.titleVariants.join(', ')}
          </p>
          <p>
            <span className="font-medium text-[#344054] dark:text-[#C4CBD8]">Competitors: </span>
            {plan.competitorFocus.join(', ') || 'None'}
          </p>
          {plan.excludeKeywords.length > 0 && (
            <p>
              <span className="font-medium text-[#344054] dark:text-[#C4CBD8]">Excluded keywords: </span>
              {plan.excludeKeywords.join(', ')}
            </p>
          )}
          <p>
            <span className="font-medium text-[#344054] dark:text-[#C4CBD8]">Sources: </span>
            {plan.sources.join(', ')}
          </p>
          <p>
            <span className="font-medium text-[#344054] dark:text-[#C4CBD8]">Deduplication: </span>
            {plan.deduplicationStrategy}
          </p>
          {session.broadenHistory.length > 0 && (
            <p className="text-amber-700 dark:text-amber-400">
              <span className="font-medium">Search broadened: </span>
              {session.broadenHistory.join(' → ')}
            </p>
          )}
        </div>
      </section>

      <QueryList title="Adzuna queries" queries={plan.adzunaQueries} />
      <QueryList title="JSearch queries" queries={plan.jsearchQueries} />
      <QueryList title="Google Jobs (SerpApi) queries" queries={plan.serpapiQueries} />

      {session.fetchErrors.length > 0 && (
        <section className="rounded-xl border border-amber-300/70 dark:border-amber-500/30 bg-amber-50/50 dark:bg-amber-950/15 p-4 text-xs text-amber-900 dark:text-amber-300 space-y-1">
          <p className="font-semibold">Source issues during collection</p>
          {session.fetchErrors.map((e, i) => (
            <p key={i}>{e}</p>
          ))}
        </section>
      )}
    </div>
  );
}
