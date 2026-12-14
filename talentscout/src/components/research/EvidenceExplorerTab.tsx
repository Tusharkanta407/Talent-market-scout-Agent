import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpDown, ExternalLink, Search, X } from 'lucide-react';
import type { JobPostingEvidence, PostingWorkMode } from '../../types/research';
import { filterAndSortEvidence, type EvidenceFilterOptions } from '../../lib/researchLogic';
import { Button, Input, Select } from '../ui/primitives';
import { cn } from '../../lib/utils';

export interface EvidenceFocus {
  label: string;
  ids: string[];
}

interface EvidenceExplorerTabProps {
  evidence: JobPostingEvidence[];
  focus?: EvidenceFocus | null;
  onClearFocus?: () => void;
}

const DEFAULT_FILTERS: EvidenceFilterOptions = {
  search: '',
  source: 'all',
  workMode: 'all',
  salaryDisclosedOnly: false,
  relevantOnly: true,
  sortBy: 'postedDaysAgo',
  sortDir: 'asc',
};

const SOURCES = ['all', 'Adzuna', 'JSearch', 'SerpApi'] as const;

export function EvidenceExplorerTab({ evidence, focus, onClearFocus }: EvidenceExplorerTabProps) {
  const [filters, setFilters] = useState<EvidenceFilterOptions>(DEFAULT_FILTERS);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // An insight's postings are always shown, even ones excluded as off-role.
  useEffect(() => {
    setFilters((prev) => ({ ...prev, ids: focus?.ids ?? null, relevantOnly: focus ? false : prev.relevantOnly }));
  }, [focus]);

  const filtered = useMemo(() => filterAndSortEvidence(evidence, filters), [evidence, filters]);
  const selectedPosting = useMemo(() => evidence.find((item) => item.id === selectedId) ?? null, [evidence, selectedId]);
  const relevantCount = useMemo(() => evidence.filter((e) => e.relevant !== false).length, [evidence]);

  const toggleSort = (field: EvidenceFilterOptions['sortBy']) => {
    setFilters((prev) => ({
      ...prev,
      sortBy: field,
      sortDir: prev.sortBy === field && prev.sortDir === 'asc' ? 'desc' : 'asc',
    }));
  };

  if (evidence.length === 0) {
    return (
      <div className="rounded-xl border border-[#E4E7EC] dark:border-[#1F2430] bg-white dark:bg-[#0E1016] p-10 text-center space-y-2">
        <p className="text-sm font-medium text-[#101828] dark:text-[#ECEEF2]">No job postings collected yet</p>
        <p className="text-xs text-[#667085] dark:text-[#858D9F]">
          Approve the search plan and the agent will collect and deduplicate postings from Adzuna, JSearch and Google Jobs.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {focus && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-[#C7D2FE] dark:border-[#2C3A5E] bg-[#F8FAFF] dark:bg-[#111624] px-3.5 py-2 text-xs">
          <span className="text-[#344054] dark:text-[#C4CBD8]">
            Showing the <span className="font-semibold">{focus.ids.length}</span> postings behind: {focus.label}
          </span>
          <button type="button" onClick={onClearFocus} className="inline-flex items-center gap-1 text-[#4668D6] dark:text-[#7898F0] hover:underline cursor-pointer">
            <X className="h-3 w-3" /> Show all
          </button>
        </div>
      )}

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-56">
            <Search className="h-3.5 w-3.5 text-[#98A2B3] dark:text-[#667085] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
            <Input
              value={filters.search}
              onChange={(e) => setFilters((prev) => ({ ...prev, search: e.target.value }))}
              placeholder="Filter company, title, skill..."
              aria-label="Filter job postings"
              className="pl-8 h-8 text-xs"
            />
          </div>

          <div role="tablist" aria-label="Filter by source" className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[#F1F3F6] dark:bg-[#12151D] border border-[#E4E7EC] dark:border-[#1F2430]">
            {SOURCES.map((src) => (
              <button
                key={src}
                type="button"
                role="tab"
                aria-selected={filters.source === src}
                onClick={() => setFilters((prev) => ({ ...prev, source: src }))}
                className={cn(
                  'px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer',
                  filters.source === src ? 'bg-white dark:bg-[#1D2230] text-[#101828] dark:text-[#F5F7FA]' : 'text-[#667085] dark:text-[#8E96A8]'
                )}
              >
                {src === 'all' ? 'All sources' : src === 'SerpApi' ? 'Google Jobs' : src}
              </button>
            ))}
          </div>

          <Select
            aria-label="Filter by work mode"
            value={filters.workMode}
            onChange={(e) => setFilters((prev) => ({ ...prev, workMode: e.target.value as 'all' | PostingWorkMode }))}
            className="w-auto h-8 text-xs"
          >
            <option value="all">All work modes</option>
            <option value="Onsite">Onsite</option>
            <option value="Hybrid">Hybrid</option>
            <option value="Remote">Remote</option>
            <option value="Unspecified">Not stated</option>
          </Select>

          <label className="inline-flex items-center gap-1.5 text-xs text-[#475467] dark:text-[#A1A9B8] cursor-pointer select-none pl-1">
            <input
              type="checkbox"
              checked={filters.salaryDisclosedOnly}
              onChange={(e) => setFilters((prev) => ({ ...prev, salaryDisclosedOnly: e.target.checked }))}
              className="rounded border-[#D0D5DD] dark:border-[#2B3242] accent-[#4668D6]"
            />
            <span>Salary disclosed</span>
          </label>
          <label className="inline-flex items-center gap-1.5 text-xs text-[#475467] dark:text-[#A1A9B8] cursor-pointer select-none pl-1" title="Postings the agent judged to be the requested role">
            <input
              type="checkbox"
              checked={filters.relevantOnly}
              onChange={(e) => setFilters((prev) => ({ ...prev, relevantOnly: e.target.checked }))}
              className="rounded border-[#D0D5DD] dark:border-[#2B3242] accent-[#4668D6]"
            />
            <span>Relevant only ({relevantCount})</span>
          </label>
        </div>

        <span className="text-xs font-mono tabular-nums text-[#667085] dark:text-[#788092] shrink-0">
          {filtered.length} of {evidence.length} postings
        </span>
      </div>

      {selectedPosting && (
        <div className="rounded-xl border border-[#C7D2FE] dark:border-[#2C3A5E] bg-[#F8FAFF] dark:bg-[#111624] p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#101828] dark:text-[#F5F7FA]">{selectedPosting.title}</h3>
              <p className="text-xs text-[#475467] dark:text-[#A1A9B8] mt-0.5">
                {selectedPosting.company} · {selectedPosting.location} · {selectedPosting.workMode} · {selectedPosting.experienceYears}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedId(null)}
              aria-label="Close posting details"
              className="h-7 w-7 inline-flex items-center justify-center rounded-md text-[#667085] hover:text-[#101828] dark:text-[#8E96A8] dark:hover:text-[#F5F7FA] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <p className="text-[13px] text-[#344054] dark:text-[#CBD2DF] leading-relaxed">{selectedPosting.summary}</p>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E4E7EC] dark:border-[#222B40] text-xs">
            <div className="text-[#475467] dark:text-[#98A1B2]">
              <span className="font-medium text-[#101828] dark:text-[#ECEEF2]">Extracted skills: </span>
              {selectedPosting.skills.join(' · ') || 'none found'}
            </div>
            <div className="flex items-center gap-3 font-mono tabular-nums text-[#667085] dark:text-[#8E96A8]">
              <span>
                {selectedPosting.sources.join(' + ')}
                {selectedPosting.publisher ? ` via ${selectedPosting.publisher}` : ''}
              </span>
              <span className="font-semibold text-[#101828] dark:text-[#F5F7FA]">{selectedPosting.salaryDisplay}</span>
              {selectedPosting.sourceUrl && (
                <a href={selectedPosting.sourceUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#4668D6] dark:text-[#7898F0] hover:underline">
                  Open posting <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          </div>
          {selectedPosting.relevant === false && (
            <p className="text-[11.5px] text-amber-700 dark:text-amber-400">Excluded from the brief: the agent judged this a different role or seniority.</p>
          )}
        </div>
      )}

      <div className="rounded-xl border border-[#E4E7EC] dark:border-[#1F2430] bg-white dark:bg-[#0E1016] overflow-x-auto">
        {filtered.length === 0 ? (
          <div className="p-8 text-center space-y-2.5">
            <p className="text-sm font-medium text-[#101828] dark:text-[#ECEEF2]">No postings match the active filters</p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setFilters(DEFAULT_FILTERS);
                onClearFocus?.();
              }}
            >
              Reset filters
            </Button>
          </div>
        ) : (
          <table className="w-full text-left border-collapse min-w-[680px]">
            <thead>
              <tr className="border-b border-[#E4E7EC] dark:border-[#1F2430] text-[11.5px] font-medium text-[#667085] dark:text-[#788092]">
                <th className="py-2.5 px-4">
                  <button type="button" onClick={() => toggleSort('company')} className="inline-flex items-center gap-1 hover:text-[#101828] dark:hover:text-[#ECEEF2] cursor-pointer">
                    <span>Employer &amp; Role</span>
                    <ArrowUpDown className="h-3 w-3 opacity-60" />
                  </button>
                </th>
                <th className="py-2.5 px-4">Skills</th>
                <th className="py-2.5 px-4">Source</th>
                <th className="py-2.5 px-4 text-right">
                  <button type="button" onClick={() => toggleSort('salaryMax')} className="inline-flex items-center gap-1 hover:text-[#101828] dark:hover:text-[#ECEEF2] cursor-pointer">
                    <span>Compensation</span>
                    <ArrowUpDown className="h-3 w-3 opacity-60" />
                  </button>
                </th>
                <th className="py-2.5 px-4 text-right">
                  <button type="button" onClick={() => toggleSort('postedDaysAgo')} className="inline-flex items-center gap-1 hover:text-[#101828] dark:hover:text-[#ECEEF2] cursor-pointer">
                    <span>Age</span>
                    <ArrowUpDown className="h-3 w-3 opacity-60" />
                  </button>
                </th>
                <th className="py-2.5 px-4 text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F2F5] dark:divide-[#191D27] text-[13px]">
              {filtered.map((item) => {
                const isSelected = item.id === selectedId;
                return (
                  <tr
                    key={item.id}
                    className={cn(
                      'transition-colors',
                      isSelected ? 'bg-[#EEF2FF]/70 dark:bg-[#161D2F]' : 'hover:bg-[#F8FAFC] dark:hover:bg-[#131722]',
                      item.relevant === false && 'opacity-60'
                    )}
                  >
                    <td className="py-3 px-4">
                      <p className="font-medium text-[#101828] dark:text-[#F5F7FA]">{item.title}</p>
                      <p className="text-[11.5px] text-[#667085] dark:text-[#788092]">
                        {item.company} · {item.location} · {item.workMode === 'Unspecified' ? 'Mode not stated' : item.workMode}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#475467] dark:text-[#A1A9B8] max-w-[210px] truncate">{item.skills.slice(0, 4).join(', ')}</td>
                    <td className="py-3 px-4 text-xs font-mono text-[#667085] dark:text-[#8E96A8] whitespace-nowrap" title={item.publisher ?? undefined}>
                      {item.sources.join(' + ')}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums font-medium text-[#101828] dark:text-[#ECEEF2] whitespace-nowrap">
                      {item.salaryDisplay}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-[#667085] dark:text-[#858D9F] whitespace-nowrap">
                      {item.postedDaysAgo == null ? '—' : `${item.postedDaysAgo}d ago`}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setSelectedId(isSelected ? null : item.id)}
                        aria-label={`Inspect posting ${item.title} at ${item.company}`}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#4668D6] dark:text-[#7898F0] hover:underline cursor-pointer"
                      >
                        <span>{isSelected ? 'Hide' : 'Details'}</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
