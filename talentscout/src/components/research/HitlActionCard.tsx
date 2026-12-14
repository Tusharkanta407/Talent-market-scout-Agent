import React, { useEffect, useMemo, useState } from 'react';
import { Check, Loader2, Plus, X } from 'lucide-react';
import type { PlanEdits, ResearchSession } from '../../types/research';
import type { BriefCorrections, ResumePayload } from '../../services/researchApi';
import { Button, Input } from '../ui/primitives';
import { cn } from '../../lib/utils';

interface HitlActionCardProps {
  session: ResearchSession;
  isBusy: boolean;
  onResume: (payload: ResumePayload) => void;
  compact?: boolean;
}

const cardClass =
  'rounded-lg border border-amber-300/70 dark:border-amber-500/30 bg-amber-50/60 dark:bg-amber-950/20 p-3.5 space-y-3';

const chipBtn = (selected: boolean) =>
  cn(
    'w-full text-left px-2.5 py-1.5 rounded-md text-xs border transition-colors flex items-center justify-between gap-2 cursor-pointer',
    selected
      ? 'bg-[#4668D6] dark:bg-[#5E83EA] text-white border-transparent'
      : 'bg-white dark:bg-[#12151C] text-[#344054] dark:text-[#C4CBD8] border-[#D0D5DD] dark:border-[#262C3D] hover:border-[#4668D6]'
  );

function BusyLabel({ busy, idle, working }: { busy: boolean; idle: string; working: string }) {
  return busy ? (
    <>
      <Loader2 className="h-3.5 w-3.5 animate-spin" />
      <span>{working}</span>
    </>
  ) : (
    <span>{idle}</span>
  );
}

/** Renders whichever human-in-the-loop pause the LangGraph run is waiting on. */
export function HitlActionCard({ session, isBusy, onResume, compact }: HitlActionCardProps) {
  const type = session.pendingInterrupt?.type;
  if (session.status !== 'awaiting_input' || !type) return null;
  if (type === 'clarification') return <ClarificationCard session={session} isBusy={isBusy} onResume={onResume} />;
  if (type === 'plan_approval') return <PlanApprovalCard session={session} isBusy={isBusy} onResume={onResume} compact={compact} />;
  return <BriefReviewCard session={session} isBusy={isBusy} onResume={onResume} />;
}

function ClarificationCard({ session, isBusy, onResume }: HitlActionCardProps) {
  const questions = session.clarifications;
  const [answers, setAnswers] = useState<Record<string, string>>({});
  useEffect(() => setAnswers({}), [session.pendingInterrupt]);
  const answered = questions.filter((q) => (answers[q.id] ?? '').trim()).length;
  const reasoning = session.pendingInterrupt?.reasoning as string | undefined;

  return (
    <section aria-label="Clarifying questions" className={cardClass}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-amber-900 dark:text-amber-300">The agent needs a few details</p>
        <span className="text-[11px] font-mono tabular-nums text-amber-800 dark:text-amber-400">
          {answered}/{questions.length}
        </span>
      </div>
      {reasoning && <p className="text-[11.5px] text-amber-900/80 dark:text-amber-200/75 leading-relaxed">{reasoning}</p>}
      <div className="space-y-3">
        {questions.map((q) => (
          <div key={q.id} className="space-y-1.5">
            <p className="text-xs font-medium text-[#101828] dark:text-[#ECEEF2] leading-snug">{q.question}</p>
            <div className="space-y-1">
              {q.options.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setAnswers((a) => ({ ...a, [q.id]: opt }))}
                  className={chipBtn(answers[q.id] === opt)}
                >
                  <span>{opt}</span>
                  {answers[q.id] === opt && <Check className="h-3.5 w-3.5 shrink-0" />}
                </button>
              ))}
            </div>
            <Input
              value={q.options.includes(answers[q.id] ?? '') ? '' : answers[q.id] ?? ''}
              onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))}
              placeholder={q.options.length ? 'Or type your own answer' : 'Your answer'}
              aria-label={`Answer: ${q.question}`}
              className="h-8 text-xs"
            />
          </div>
        ))}
      </div>
      <Button
        variant="primary"
        size="sm"
        disabled={isBusy || answered === 0}
        onClick={() => onResume({ answers })}
        className="w-full"
      >
        <BusyLabel busy={isBusy} idle="Send answers" working="Agent is thinking..." />
      </Button>
    </section>
  );
}

function ChipList({
  label,
  values,
  onChange,
  placeholder,
}: {
  label: string;
  values: string[];
  onChange: (next: string[]) => void;
  placeholder: string;
}) {
  const [draft, setDraft] = useState('');
  const add = () => {
    const v = draft.trim();
    if (v && !values.includes(v)) onChange([...values, v]);
    setDraft('');
  };
  return (
    <div className="space-y-1.5">
      <p className="text-[11.5px] font-medium text-[#344054] dark:text-[#C4CBD8]">{label}</p>
      <div className="flex flex-wrap gap-1.5">
        {values.map((v) => (
          <span
            key={v}
            className="inline-flex items-center gap-1 rounded-md border border-[#D0D5DD] dark:border-[#262C3D] bg-white dark:bg-[#12151C] px-2 py-0.5 text-xs text-[#344054] dark:text-[#C4CBD8]"
          >
            {v}
            <button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(values.filter((x) => x !== v))} className="cursor-pointer opacity-60 hover:opacity-100">
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
      </div>
      <div className="flex gap-1.5">
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add();
            }
          }}
          placeholder={placeholder}
          aria-label={placeholder}
          className="h-7 text-xs"
        />
        <Button variant="outline" size="sm" onClick={add} disabled={!draft.trim()} aria-label={`Add ${label}`}>
          <Plus className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}

function PlanApprovalCard({ session, isBusy, onResume, compact }: HitlActionCardProps) {
  const plan = session.searchPlan;
  const [titles, setTitles] = useState<string[]>(plan?.titleVariants ?? []);
  const [competitors, setCompetitors] = useState<string[]>(plan?.competitorFocus ?? []);
  const [location, setLocation] = useState(plan?.location ?? '');
  const [days, setDays] = useState(plan?.maxDaysOld ?? 30);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    setTitles(plan?.titleVariants ?? []);
    setCompetitors(plan?.competitorFocus ?? []);
    setLocation(plan?.location ?? '');
    setDays(plan?.maxDaysOld ?? 30);
  }, [plan]);

  const edits = useMemo<PlanEdits>(() => {
    if (!plan) return {};
    const e: PlanEdits = {};
    if (JSON.stringify(titles) !== JSON.stringify(plan.titleVariants)) e.title_variants = titles;
    if (JSON.stringify(competitors) !== JSON.stringify(plan.competitorFocus)) e.competitors = competitors;
    if (location.trim() && location.trim() !== plan.location) e.location = location.trim();
    if (days !== plan.maxDaysOld) e.max_days_old = days;
    return e;
  }, [plan, titles, competitors, location, days]);
  const hasEdits = Object.keys(edits).length > 0;

  if (!plan) return null;
  return (
    <section aria-label="Search plan approval" className={cardClass}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-amber-900 dark:text-amber-300">Approve the search plan</p>
        <button type="button" onClick={() => setEditing((v) => !v)} className="text-[11.5px] font-medium text-[#4668D6] dark:text-[#7898F0] hover:underline cursor-pointer">
          {editing ? 'Done editing' : 'Edit plan'}
        </button>
      </div>

      {!editing ? (
        <dl className={cn('grid gap-2 text-xs', compact ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2')}>
          <div>
            <dt className="text-[#667085] dark:text-[#8E96A8]">Job titles</dt>
            <dd className="font-medium text-[#101828] dark:text-[#ECEEF2]">{titles.join(', ')}</dd>
          </div>
          <div>
            <dt className="text-[#667085] dark:text-[#8E96A8]">Location &amp; window</dt>
            <dd className="font-medium text-[#101828] dark:text-[#ECEEF2]">
              {location} ({plan.countryCode.toUpperCase()}) · last {days} days
            </dd>
          </div>
          <div>
            <dt className="text-[#667085] dark:text-[#8E96A8]">Sources</dt>
            <dd className="font-medium text-[#101828] dark:text-[#ECEEF2]">{plan.sources.join(', ')}</dd>
          </div>
          <div>
            <dt className="text-[#667085] dark:text-[#8E96A8]">Competitors</dt>
            <dd className="font-medium text-[#101828] dark:text-[#ECEEF2]">{competitors.join(', ') || 'None'}</dd>
          </div>
          {plan.rationale && (
            <div className={compact ? '' : 'sm:col-span-2'}>
              <dt className="text-[#667085] dark:text-[#8E96A8]">Why</dt>
              <dd className="text-[#344054] dark:text-[#C4CBD8] leading-relaxed">{plan.rationale}</dd>
            </div>
          )}
        </dl>
      ) : (
        <div className="space-y-3">
          <ChipList label="Job titles to search" values={titles} onChange={setTitles} placeholder="Add a title" />
          <ChipList label="Competitors" values={competitors} onChange={setCompetitors} placeholder="Add a competitor" />
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1 text-[11.5px] font-medium text-[#344054] dark:text-[#C4CBD8]">
              <span>Location</span>
              <Input value={location} onChange={(e) => setLocation(e.target.value)} className="h-7 text-xs" />
            </label>
            <label className="space-y-1 text-[11.5px] font-medium text-[#344054] dark:text-[#C4CBD8]">
              <span>Posted within</span>
              <select
                value={days}
                onChange={(e) => setDays(Number(e.target.value))}
                className="w-full h-7 rounded-md border border-[#D0D5DD] dark:border-[#262C3D] bg-white dark:bg-[#12151C] px-2 text-xs"
              >
                {[14, 30, 60, 90].map((d) => (
                  <option key={d} value={d}>
                    {d} days
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      )}

      <div className="flex gap-2">
        <Button
          variant="primary"
          size="sm"
          disabled={isBusy || titles.length === 0}
          onClick={() => onResume(hasEdits ? { action: 'edit', plan: edits } : { action: 'approve' })}
          className="flex-1"
        >
          <BusyLabel busy={isBusy} idle={hasEdits ? 'Save edits & run' : 'Approve & run'} working="Running research..." />
        </Button>
        <Button variant="outline" size="sm" disabled={isBusy} onClick={() => onResume({ action: 'cancel' })}>
          Cancel
        </Button>
      </div>
    </section>
  );
}

function BriefReviewCard({ session, isBusy, onResume }: HitlActionCardProps) {
  const brief = session.brief;
  const [mode, setMode] = useState<'idle' | 'edit' | 'refine'>('idle');
  const [instruction, setInstruction] = useState('');
  const [title, setTitle] = useState(brief?.recommendations.suggestedTitle ?? '');
  const [band, setBand] = useState(brief?.recommendations.suggestedSalaryRange ?? '');
  const [note, setNote] = useState('');

  useEffect(() => {
    setMode('idle');
    setTitle(brief?.recommendations.suggestedTitle ?? '');
    setBand(brief?.recommendations.suggestedSalaryRange ?? '');
    setNote('');
  }, [brief?.generatedAt]);

  const corrections: BriefCorrections = {};
  if (brief && title.trim() && title.trim() !== brief.recommendations.suggestedTitle) corrections.suggested_title = title.trim();
  if (brief && band.trim() && band.trim() !== brief.recommendations.suggestedSalaryRange) corrections.salary_band = band.trim();
  if (note.trim()) corrections.add_note = note.trim();

  return (
    <section aria-label="Brief review" className={cardClass}>
      <p className="text-xs font-semibold text-amber-900 dark:text-amber-300">Review the brief before it is saved</p>
      <p className="text-[11.5px] text-amber-900/80 dark:text-amber-200/75 leading-relaxed">
        Approve as is, correct a detail, or ask the agent to re-run with a change (for example “compare with Uber” or
        “focus on senior roles”).
      </p>

      {mode === 'edit' && (
        <div className="space-y-2">
          <label className="block space-y-1 text-[11.5px] font-medium text-[#344054] dark:text-[#C4CBD8]">
            <span>Suggested job title</span>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} className="h-7 text-xs" />
          </label>
          <label className="block space-y-1 text-[11.5px] font-medium text-[#344054] dark:text-[#C4CBD8]">
            <span>Salary band</span>
            <Input value={band} onChange={(e) => setBand(e.target.value)} className="h-7 text-xs" />
          </label>
          <label className="block space-y-1 text-[11.5px] font-medium text-[#344054] dark:text-[#C4CBD8]">
            <span>Add a note for the client</span>
            <Input value={note} onChange={(e) => setNote(e.target.value)} className="h-7 text-xs" />
          </label>
          <Button
            variant="primary"
            size="sm"
            disabled={isBusy || Object.keys(corrections).length === 0}
            onClick={() => onResume({ action: 'edit', corrections })}
            className="w-full"
          >
            <BusyLabel busy={isBusy} idle="Save corrections & approve" working="Saving..." />
          </Button>
        </div>
      )}

      {mode === 'refine' && (
        <div className="space-y-2">
          <textarea
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            rows={2}
            placeholder="What should the agent change?"
            aria-label="Refinement instruction"
            className="w-full rounded-md border border-[#D0D5DD] dark:border-[#262C3D] bg-white dark:bg-[#12151C] px-2.5 py-1.5 text-xs resize-none focus:outline-none focus:border-[#4668D6]"
          />
          <Button
            variant="primary"
            size="sm"
            disabled={isBusy || !instruction.trim()}
            onClick={() => onResume({ action: 'refine', instruction: instruction.trim() })}
            className="w-full"
          >
            <BusyLabel busy={isBusy} idle="Re-run with this change" working="Updating plan..." />
          </Button>
        </div>
      )}

      {mode === 'idle' && (
        <div className="space-y-2">
          <Button variant="primary" size="sm" disabled={isBusy} onClick={() => onResume({ action: 'approve' })} className="w-full">
            <BusyLabel busy={isBusy} idle="Approve brief" working="Saving..." />
          </Button>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={isBusy} onClick={() => setMode('edit')} className="flex-1">
              Correct details
            </Button>
            <Button variant="outline" size="sm" disabled={isBusy} onClick={() => setMode('refine')} className="flex-1">
              Request changes
            </Button>
          </div>
        </div>
      )}
      {mode !== 'idle' && (
        <button type="button" onClick={() => setMode('idle')} className="text-[11.5px] text-[#667085] hover:underline cursor-pointer">
          Back
        </button>
      )}
    </section>
  );
}
