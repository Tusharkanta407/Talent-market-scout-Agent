import React, { useRef, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowDown, Check, ChevronDown, Download } from 'lucide-react';
import type { Confidence, MarketBrief, MarketOutlook } from '../../types/research';
import { Button } from '../ui/primitives';
import { cn } from '../../lib/utils';

interface MarketBriefTabProps {
  brief: MarketBrief;
  isDark: boolean;
  /** True while the run is paused at the brief-review step. */
  canApprove: boolean;
  isBusy: boolean;
  onApproveBrief: () => void;
  onExportMarkdown: () => void;
  onShowEvidence: (label: string, ids: string[]) => void;
}

const OUTLOOK_CLASS: Record<MarketOutlook, string> = {
  Favourable: 'text-emerald-600 dark:text-emerald-400',
  Competitive: 'text-amber-600 dark:text-amber-400',
  'Hard to fill': 'text-red-600 dark:text-red-400',
};

const CONFIDENCE_CLASS: Record<Confidence, string> = {
  High: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-400 dark:border-emerald-800/50',
  Medium: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/30 dark:text-amber-400 dark:border-amber-800/50',
  Low: 'bg-slate-50 text-slate-600 border-slate-200 dark:bg-slate-900/40 dark:text-slate-400 dark:border-slate-700/50',
};

export function ConfidenceBadge({ level, title }: { level: Confidence; title?: string }) {
  return (
    <span title={title} className={cn('inline-flex items-center rounded border px-1.5 py-0.5 text-[10.5px] font-medium', CONFIDENCE_CLASS[level])}>
      {level}
    </span>
  );
}

export function MarketBriefTab({
  brief,
  isDark,
  canApprove,
  isBusy,
  onApproveBrief,
  onExportMarkdown,
  onShowEvidence,
}: MarketBriefTabProps) {
  const analyticsRef = useRef<HTMLDivElement>(null);
  const [notesOpen, setNotesOpen] = useState(false);

  const axisColor = isDark ? '#788092' : '#667085';
  const gridColor = isDark ? '#1B1F2B' : '#ECEFF4';
  const barColor = isDark ? '#5E83EA' : '#4668D6';
  const barSecondary = isDark ? '#4B6FD4' : '#7B98F0';
  const tooltipStyle = {
    backgroundColor: isDark ? '#141822' : '#FFFFFF',
    borderColor: isDark ? '#252B3B' : '#E4E7EC',
    borderRadius: '8px',
    fontSize: '12px',
    color: isDark ? '#F1F3F7' : '#101828',
  };

  const primarySkills = brief.topSkills.slice(0, 6);
  const rn = brief.runNotes;
  const rec = brief.recommendations;
  const employers = brief.competitorDemand.filter((c) => c.activePostings > 0);

  return (
    <div className="space-y-6">
      <section aria-label="Key market indicators" className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="rounded-xl border border-[#E4E7EC] dark:border-[#232733] bg-white dark:bg-[#090A0E] px-4 py-4">
          <p className="text-[12.5px] text-[#667085] dark:text-[#8E95A5]">Relevant postings</p>
          <p className="mt-1.5 text-[24px] font-semibold tabular-nums tracking-tight text-[#101828] dark:text-white leading-none">{brief.totalPostings}</p>
          <p className="mt-1.5 text-[11.5px] text-[#667085] dark:text-[#8E95A5]">from {brief.uniqueEmployers} employers</p>
        </div>
        <div className="rounded-xl border border-[#E4E7EC] dark:border-[#232733] bg-white dark:bg-[#090A0E] px-4 py-4">
          <p className="text-[12.5px] text-[#667085] dark:text-[#8E95A5]">Median advertised pay</p>
          <p className="mt-1.5 text-[24px] font-semibold tabular-nums tracking-tight text-[#101828] dark:text-white leading-none">{brief.medianPayFormatted}</p>
          <p className="mt-1.5 text-[11.5px] text-[#667085] dark:text-[#8E95A5]">
            {brief.salaryDisclosed} of {brief.totalPostings} disclose pay ({Math.round(brief.salaryDisclosureRate * 100)}%)
          </p>
        </div>
        <div className="rounded-xl border border-[#E4E7EC] dark:border-[#232733] bg-white dark:bg-[#090A0E] px-4 py-4">
          <p className="text-[12.5px] text-[#667085] dark:text-[#8E95A5]">Hiring outlook</p>
          <p className={cn('mt-1.5 text-[24px] font-semibold tracking-tight leading-none', OUTLOOK_CLASS[brief.outlook])}>{brief.outlook}</p>
          <p className="mt-1.5 text-[11.5px] text-[#667085] dark:text-[#8E95A5] line-clamp-2" title={brief.outlookSummary}>
            {brief.outlookSummary}
          </p>
        </div>
      </section>

      <p className="text-[14px] leading-relaxed text-[#344054] dark:text-[#C9CFDB]">{brief.executiveSummary}</p>

      <section aria-label="Most requested skills" className="space-y-4">
        <h2 className="text-[16px] font-semibold text-[#101828] dark:text-white">Most requested skills</h2>
        <div className="space-y-3">
          {primarySkills.map((item) => (
            <button
              key={item.skill}
              type="button"
              onClick={() => item.postingIds?.length && onShowEvidence(`${item.skill} skill`, item.postingIds)}
              className="w-full grid grid-cols-[120px_1fr_70px] items-center gap-4 text-left cursor-pointer group"
              title={`${item.skill}: ${item.postingCount} of ${brief.totalPostings} postings. Click to see them.`}
            >
              <span className="text-[14px] text-[#1D2939] dark:text-[#E5E8F0] truncate group-hover:underline">{item.skill}</span>
              <div className="h-3.5 rounded-full bg-[#ECEFF4] dark:bg-[#161820] overflow-hidden">
                <div className="h-full rounded-full bg-[#4668D6] dark:bg-[#5E83EA] transition-all duration-300" style={{ width: `${Math.min(100, Math.max(4, item.percentage))}%` }} />
              </div>
              <span className="text-xs font-mono tabular-nums text-[#667085] dark:text-[#8E95A5] text-right">
                {item.percentage}% · {item.postingCount}
              </span>
            </button>
          ))}
          {primarySkills.length === 0 && <p className="text-xs text-[#667085]">No skills were consistently requested.</p>}
        </div>
      </section>

      <section aria-label="Hiring recommendations" className="rounded-xl border border-[#E4E7EC] dark:border-[#232733] bg-white dark:bg-[#090A0E] px-5 py-4 space-y-2">
        <h2 className="text-[15.5px] font-semibold text-[#101828] dark:text-white">Hiring recommendations</h2>
        <div className="space-y-1.5 text-[14px] text-[#344054] dark:text-[#D9DDE8]">
          <p>
            <span>Job title: </span>
            <span className="font-medium text-[#101828] dark:text-white">{rec.suggestedTitle}</span>
            {rec.titleRationale && <span className="text-[12.5px] text-[#667085] dark:text-[#8E95A5]"> ({rec.titleRationale})</span>}
          </p>
          <p className="flex flex-wrap items-center gap-2">
            <span>Salary band: </span>
            <span className="font-medium tabular-nums text-[#101828] dark:text-white">{rec.suggestedSalaryRange}</span>
            <ConfidenceBadge level={rec.salaryBandConfidence} title="Based on how many postings disclose pay" />
          </p>
          <p>
            <span>Lead the job ad with: </span>
            <span className="font-medium text-[#101828] dark:text-white">{rec.leadSkills || 'n/a'}</span>
          </p>
          <p className="text-[13px] text-[#475467] dark:text-[#A8B0BF]">{rec.sourcingChannel}</p>
          {rec.notes.length > 0 && (
            <ul className="pt-1 space-y-1 text-[13px] text-[#475467] dark:text-[#A8B0BF] list-disc pl-4">
              {rec.notes.map((note, idx) => (
                <li key={idx} className="leading-relaxed">{note}</li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <div className="grid grid-cols-3 items-center pt-1">
        <div />
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => analyticsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            aria-label="Scroll to detailed market analytics"
            className="h-10 w-10 rounded-full border border-[#D0D5DD] dark:border-[#2C3140] bg-white dark:bg-[#0B0D12] text-[#475467] dark:text-[#D5DAE5] hover:border-[#4668D6] dark:hover:border-[#5E83EA] inline-flex items-center justify-center transition-colors cursor-pointer"
          >
            <ArrowDown className="h-4 w-4" />
          </button>
        </div>
        <div className="flex justify-end">
          {brief.approved ? (
            <Button variant="secondary" disabled className="h-10 px-7 text-[14px] rounded-lg">
              <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <span>Brief approved</span>
            </Button>
          ) : canApprove ? (
            <Button variant="primary" onClick={onApproveBrief} disabled={isBusy} className="h-10 px-7 text-[14px] rounded-lg">
              <span>{isBusy ? 'Saving...' : 'Approve brief'}</span>
            </Button>
          ) : null}
        </div>
      </div>

      <div ref={analyticsRef} className="pt-6 border-t border-[#E4E7EC] dark:border-[#1E212B] space-y-6">
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[15px] font-semibold text-[#101828] dark:text-white">Insights and evidence</h2>
            <Button variant="outline" size="sm" onClick={onExportMarkdown}>
              <Download className="h-3.5 w-3.5" />
              <span>Download brief (.md)</span>
            </Button>
          </div>
          <div className="rounded-xl border border-[#E4E7EC] dark:border-[#232733] bg-white dark:bg-[#0B0C10] divide-y divide-[#F0F2F5] dark:divide-[#191D27]">
            {brief.insights.map((ins) => (
              <div key={ins.factId} className="px-4 py-3 flex items-start gap-3">
                <ConfidenceBadge level={ins.confidence} title={ins.confidenceReason} />
                <div className="flex-1 min-w-0">
                  <p className="text-[13.5px] text-[#1D2939] dark:text-[#E5E8F0] leading-relaxed">{ins.text}</p>
                  <p className="mt-0.5 text-[11.5px] text-[#667085] dark:text-[#8E95A5] capitalize">{ins.dimension}</p>
                </div>
                <button
                  type="button"
                  disabled={!ins.postingIds.length}
                  onClick={() => onShowEvidence(ins.text, ins.postingIds)}
                  className="shrink-0 text-xs font-mono tabular-nums text-[#4668D6] dark:text-[#7898F0] hover:underline disabled:text-[#98A2B3] disabled:no-underline cursor-pointer"
                >
                  {ins.postingCount} of {ins.baseCount}
                </button>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#667085] dark:text-[#8E96A8] tabular-nums">
            <span>P25: {brief.p25PayFormatted}</span>
            <span aria-hidden="true">·</span>
            <span>Median: {brief.medianPayFormatted}</span>
            <span aria-hidden="true">·</span>
            <span>P75: {brief.p75PayFormatted}</span>
            {Object.keys(brief.recency).length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  Posted in last 7 days: {brief.recency.last_7_days ?? brief.recency.last7Days ?? '—'}
                </span>
              </>
            )}
          </div>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl border border-[#E4E7EC] dark:border-[#232733] bg-white dark:bg-[#0B0C10] p-4 space-y-3">
            <div>
              <h3 className="text-sm font-semibold text-[#101828] dark:text-[#ECEEF2]">Compensation distribution</h3>
              <p className="text-xs text-[#667085] dark:text-[#788092]">Postings by disclosed annual pay ({brief.salaryDisclosed} postings)</p>
            </div>
            <div className="h-[210px] w-full">
              {brief.salaryDistribution.length ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={brief.salaryDistribution} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridColor} />
                    <XAxis dataKey="band" tick={{ fill: axisColor, fontSize: 10 }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                    <Tooltip cursor={{ fill: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(15,23,42,0.04)' }} contentStyle={tooltipStyle} />
                    <Bar dataKey="count" name="Postings" fill={barColor} radius={[4, 4, 0, 0]} maxBarSize={36} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <p className="h-full flex items-center justify-center text-xs text-[#667085]">Too few postings disclose pay to chart.</p>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-[#E4E7EC] dark:border-[#232733] bg-white dark:bg-[#0B0C10] p-4 space-y-3">
            <div>
              <h3 className="text-sm font-semibold text-[#101828] dark:text-[#ECEEF2]">Who is hiring</h3>
              <p className="text-xs text-[#667085] dark:text-[#788092]">Postings per employer (requested competitors first)</p>
            </div>
            <div className="h-[210px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={employers} layout="vertical" margin={{ top: 4, right: 16, left: 10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={gridColor} />
                  <XAxis type="number" allowDecimals={false} tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="company" width={90} tick={{ fill: axisColor, fontSize: 10 }} axisLine={false} tickLine={false} />
                  <Tooltip cursor={{ fill: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(15,23,42,0.04)' }} contentStyle={tooltipStyle} />
                  <Bar dataKey="activePostings" name="Postings" fill={barSecondary} radius={[0, 4, 4, 0]} maxBarSize={18} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        <section className="rounded-xl border border-[#E4E7EC] dark:border-[#232733] bg-white dark:bg-[#0B0C10] overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[480px]">
            <thead>
              <tr className="border-b border-[#E4E7EC] dark:border-[#1E212B] text-[11.5px] font-medium text-[#667085] dark:text-[#788092]">
                <th className="py-2.5 px-4">Employer</th>
                <th className="py-2.5 px-4">Work mode</th>
                <th className="py-2.5 px-4 text-right">Postings</th>
                <th className="py-2.5 px-4 text-right">Median pay</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F2F5] dark:divide-[#191D27] text-[13px]">
              {brief.competitorDemand.map((peer) => (
                <tr key={peer.company}>
                  <td className="py-2.5 px-4 font-medium text-[#101828] dark:text-[#ECEEF2]">
                    {peer.postingIds?.length ? (
                      <button type="button" onClick={() => onShowEvidence(`${peer.company} postings`, peer.postingIds!)} className="hover:underline cursor-pointer">
                        {peer.company}
                      </button>
                    ) : (
                      peer.company
                    )}
                    {peer.isRequestedCompetitor && <span className="ml-1.5 text-[10.5px] font-normal text-[#667085]">competitor</span>}
                  </td>
                  <td className="py-2.5 px-4 text-[#475467] dark:text-[#A1A9B8]">{peer.workMode === 'Unspecified' ? '—' : peer.workMode}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#344054] dark:text-[#C4CBD8]">
                    {peer.activePostings || (peer.isRequestedCompetitor ? 'none found' : 0)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-[#101828] dark:text-white">{peer.medianPayFormatted}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="rounded-xl border border-[#E4E7EC] dark:border-[#232733] bg-white dark:bg-[#0B0C10]">
          <button type="button" onClick={() => setNotesOpen((v) => !v)} className="w-full flex items-center justify-between px-4 py-3 text-left cursor-pointer">
            <span className="text-sm font-semibold text-[#101828] dark:text-[#ECEEF2]">How this brief was produced</span>
            <ChevronDown className={cn('h-4 w-4 text-[#667085] transition-transform', notesOpen && 'rotate-180')} />
          </button>
          {notesOpen && (
            <div className="px-4 pb-4 space-y-2 text-xs text-[#475467] dark:text-[#A1A9B8] leading-relaxed">
              <p>
                Fetched {rn.postingsFetched} postings, removed {rn.duplicatesRemoved} cross-source duplicates, analysed {rn.postingsAnalysed},
                excluded {rn.postingsExcluded} as a different role or seniority. Fetch attempts: {rn.fetchAttempts}.
              </p>
              <p>Sources: {Object.entries(rn.sourcesUsed).map(([k, v]) => `${k} (${v})`).join(', ') || 'none'}</p>
              {rn.questionsAsked.length > 0 && (
                <div>
                  <p className="font-medium text-[#344054] dark:text-[#C4CBD8]">Clarifications</p>
                  <ul className="list-disc pl-4">
                    {rn.questionsAsked.map((q, i) => (
                      <li key={i}>
                        {q.question}: <span className="font-medium">{q.answer || '(no answer)'}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {[...rn.assumptions, ...rn.planEdits, ...rn.broadenSteps].map((x, i) => (
                <p key={`a${i}`}>• {x}</p>
              ))}
              {[...rn.sourceErrors, ...rn.warnings].map((x, i) => (
                <p key={`w${i}`} className="text-amber-700 dark:text-amber-400">⚠ {x}</p>
              ))}
              {brief.corrections.length > 0 && <p>CSM corrections: {brief.corrections.join('; ')}</p>}
              <p>Models: {rn.modelsUsed.join(', ')}</p>
            </div>
          )}
        </section>

        <p className="text-[11.5px] text-[#667085] dark:text-[#788092]">
          Hiring outlook is a demand-side proxy: job postings measure employer demand, not candidate supply. Pay figures use only
          salaries the employer disclosed.
        </p>
      </div>
    </div>
  );
}
