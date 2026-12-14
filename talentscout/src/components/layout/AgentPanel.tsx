import React, { useRef, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowUp,
  Loader2,
  PanelRightClose,
  RefreshCw,
  X,
} from 'lucide-react';
import type {
  ClientAccount,
  ResearchSession,
  TimelineStepStatus,
} from '../../types/research';
import type { DraftPlanState, ResumePayload } from '../../services/researchApi';
import { cn } from '../../lib/utils';
import { Button } from '../ui/primitives';
import { HitlActionCard } from '../research/HitlActionCard';

interface AgentPanelProps {
  session: ResearchSession | null;
  client: ClientAccount | null;
  activeDraftPlan?: DraftPlanState | null;
  collapsed: boolean;
  mobileOpen: boolean;
  isBusy: boolean;
  isRefining: boolean;
  agentError: string | null;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
  onResume: (sessionId: string, payload: ResumePayload) => void;
  onRetryExecution: (sessionId: string) => void;
  onSendMessage: (sessionId: string, message: string) => Promise<void>;
  onDismissError: () => void;
  onStartNewResearch: () => void;
}

function TimelineDot({ status }: { status: TimelineStepStatus }) {
  if (status === 'completed') {
    return (
      <span
        className="h-2.5 w-2.5 rounded-full bg-[#1EA86B] shrink-0"
        aria-hidden="true"
      />
    );
  }
  if (status === 'running') {
    return (
      <Loader2
        className="h-3.5 w-3.5 text-[#5E83EA] animate-spin shrink-0 -ml-0.5"
        aria-hidden="true"
      />
    );
  }
  if (status === 'awaiting_input') {
    return (
      <span
        className="h-2.5 w-2.5 rounded-full bg-amber-500 shrink-0"
        aria-hidden="true"
      />
    );
  }
  if (status === 'failed') {
    return (
      <span
        className="h-2.5 w-2.5 rounded-full bg-red-500 shrink-0"
        aria-hidden="true"
      />
    );
  }
  return (
    <span
      className="h-2.5 w-2.5 rounded-full border border-[#CBD5E1] dark:border-[#3A4154] shrink-0"
      aria-hidden="true"
    />
  );
}

export function AgentPanel({
  session,
  client,
  activeDraftPlan,
  collapsed,
  mobileOpen,
  isBusy,
  isRefining,
  agentError,
  onToggleCollapse,
  onCloseMobile,
  onResume,
  onRetryExecution,
  onSendMessage,
  onDismissError,
  onStartNewResearch,
}: AgentPanelProps) {
  const [draft, setDraft] = useState('');
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [session?.messages.length, session?.timeline.length, isRefining]);

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!session || !draft.trim() || isRefining) return;
    const text = draft.trim();
    setDraft('');
    await onSendMessage(session.id, text);
  };

  const panelBody = (
    <div className="flex h-full flex-col bg-[#F8F9FB] dark:bg-[#090A0D] border-l border-[#E4E7EC] dark:border-[#1E212B]">
      {/* Header matching reference screenshot */}
      <div className="flex h-14 items-center justify-between px-5 shrink-0">
        <h2 className="text-[16px] font-semibold text-[#101828] dark:text-white leading-tight">
          Agent workspace
        </h2>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Collapse agent panel"
            className="hidden xl:inline-flex h-7 w-7 items-center justify-center rounded-md text-[#667085] hover:text-[#101828] hover:bg-[#ECEFF4] dark:text-[#6E7687] dark:hover:text-white dark:hover:bg-[#171A23] transition-colors cursor-pointer"
          >
            <PanelRightClose className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close agent panel"
            className="xl:hidden inline-flex h-7 w-7 items-center justify-center rounded-md text-[#667085] hover:text-[#101828] dark:text-[#7D8597] dark:hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Scrollable Activity + Clarifications + Conversation */}
      <div className="flex-1 overflow-y-auto px-5 pb-4 space-y-5">
        {!session ? (
          activeDraftPlan ? (
            /* Live draft plan preview while chatting in + New research */
            <div className="space-y-5">
              <section aria-label="Drafting activity">
                <p className="text-[11px] font-medium tracking-wider uppercase text-[#667085] dark:text-[#6E7687] mb-3">
                  Activity
                </p>
                <ol className="space-y-3">
                  <li className="flex items-center gap-3 text-[13.5px] text-[#101828] dark:text-[#ECEEF2]">
                    <TimelineDot status="completed" />
                    <span>Request understood</span>
                  </li>
                  <li className="flex items-center gap-3 text-[13.5px] text-[#101828] dark:text-[#ECEEF2]">
                    <TimelineDot status="completed" />
                    <span>Draft plan updated</span>
                  </li>
                  <li className="flex items-center gap-3 text-[13.5px] text-amber-700 dark:text-amber-400">
                    <TimelineDot status="awaiting_input" />
                    <span>Awaiting plan approval</span>
                  </li>
                  <li className="flex items-center gap-3 text-[13.5px] text-[#98A2B3] dark:text-[#555D6E]">
                    <TimelineDot status="pending" />
                    <span>Adzuna, JSearch &amp; Google Jobs search</span>
                  </li>
                  <li className="flex items-center gap-3 text-[13.5px] text-[#98A2B3] dark:text-[#555D6E]">
                    <TimelineDot status="pending" />
                    <span>Brief synthesis</span>
                  </li>
                </ol>
              </section>

              <div className="border-t border-[#E4E7EC] dark:border-[#1E212B]" />

              <section className="space-y-2.5 text-xs">
                <p className="text-[11px] font-medium tracking-wider uppercase text-[#667085] dark:text-[#6E7687]">
                  Live draft parameters
                </p>
                <div className="rounded-lg border border-[#E4E7EC] dark:border-[#1F2430] bg-white dark:bg-[#101218] p-3.5 space-y-2">
                  <p className="text-[13px] font-semibold text-[#101828] dark:text-white">
                    {activeDraftPlan.roleTitle}
                  </p>
                  <p className="text-[#475467] dark:text-[#98A1B2]">
                    {[activeDraftPlan.location, activeDraftPlan.experienceBand, activeDraftPlan.workMode]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  <p className="text-[#475467] dark:text-[#98A1B2]">
                    Skills: {activeDraftPlan.prioritySkills.join(', ') || '—'}
                  </p>
                  <p className="text-[#475467] dark:text-[#98A1B2]">
                    Competitors: {activeDraftPlan.competitors.join(', ') || '—'}
                  </p>
                  <p className="font-mono tabular-nums text-[#667085] dark:text-[#788092]">
                    {activeDraftPlan.readyToRun ? 'Ready to run' : 'Needs role and location'}
                  </p>
                </div>
              </section>
            </div>
          ) : (
            <div className="space-y-4 pt-1">
              <p className="text-xs leading-relaxed text-[#475467] dark:text-[#98A1B2]">
                Select a research session to follow the agent step by step, answer its questions,
                approve search plans, or ask about the findings in chat.
              </p>
              <div className="rounded-lg border border-[#E4E7EC] dark:border-[#1F2430] bg-white dark:bg-[#111319] p-3.5 space-y-2">
                <p className="text-xs font-medium text-[#101828] dark:text-[#ECEEF2]">
                  Human-in-the-loop workflow
                </p>
                <ol className="space-y-1.5 text-xs text-[#475467] dark:text-[#98A1B2]">
                  <li>1. Describe the hiring need (chat or form)</li>
                  <li>2. Answer clarifying questions if the request is vague</li>
                  <li>3. Approve or edit the search plan</li>
                  <li>4. Review, refine and approve the brief</li>
                </ol>
              </div>
              <Button variant="outline" size="sm" onClick={onStartNewResearch} className="w-full">
                Draft new research plan
              </Button>
            </div>
          )
        ) : (
          <>
            {/* Activity Timeline matching reference screenshot clean single-line rows */}
            <section aria-label="Agent execution activity">
              <p className="text-[11px] font-medium tracking-wider uppercase text-[#667085] dark:text-[#6E7687] mb-3.5">
                Activity
              </p>
              <ol className="space-y-3.5">
                {session.timeline.map((step) => (
                  <li
                    key={step.id}
                    className="flex items-center gap-3"
                    title={step.detail || step.label}
                  >
                    <TimelineDot status={step.status} />
                    <span
                      className={cn(
                        'text-[13.5px] leading-snug truncate',
                        step.status === 'pending'
                          ? 'text-[#98A2B3] dark:text-[#5B6374]'
                          : step.status === 'failed'
                            ? 'text-red-600 dark:text-red-400 font-medium'
                            : 'text-[#101828] dark:text-[#ECEEF2]'
                      )}
                    >
                      {step.label}
                    </span>
                  </li>
                ))}
              </ol>
            </section>

            <div className="border-t border-[#E4E7EC] dark:border-[#1E212B]" />

            <HitlActionCard
              session={session}
              isBusy={isBusy}
              compact
              onResume={(payload) => onResume(session.id, payload)}
            />

            {/* Failed state retry */}
            {session.status === 'failed' && (
              <section className="rounded-lg border border-red-300/80 dark:border-red-500/35 bg-red-50/70 dark:bg-red-950/20 p-3.5 space-y-2.5">
                <div className="flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                  <p className="text-xs text-red-800 dark:text-red-300 leading-relaxed">
                    {session.errorMessage || 'An error interrupted data collection.'}
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isBusy}
                  onClick={() => onRetryExecution(session.id)}
                  className="w-full"
                >
                  <RefreshCw className={cn('h-3.5 w-3.5', isBusy && 'animate-spin')} />
                  <span>{isBusy ? 'Retrying collection...' : 'Retry execution'}</span>
                </Button>
              </section>
            )}

            {/* Error toast */}
            {agentError && (
              <div
                role="alert"
                className="rounded-lg border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-950/30 p-3 text-xs text-red-800 dark:text-red-300 flex items-start justify-between gap-2"
              >
                <span className="leading-relaxed">{agentError}</span>
                <button
                  type="button"
                  onClick={onDismissError}
                  aria-label="Dismiss agent error"
                  className="shrink-0 opacity-75 hover:opacity-100 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Research Assistant Proper Chat Section */}
            <section aria-label="Research assistant conversation" className="space-y-3">
              <p className="text-[11px] font-medium tracking-wider uppercase text-[#667085] dark:text-[#6E7687]">
                Research assistant
              </p>

              <div className="space-y-2.5">
                {session.messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={cn(
                      'rounded-lg px-3.5 py-3 text-[13.5px] leading-relaxed',
                      msg.role === 'assistant'
                        ? 'bg-white dark:bg-[#13151B] border border-[#E4E7EC] dark:border-[#1E212B] text-[#1D2939] dark:text-[#ECEEF2]'
                        : 'bg-[#EEF2FF] dark:bg-[#1A233A] border border-[#C7D2FE] dark:border-[#2C3C66] text-[#1E3A8A] dark:text-[#E2EBFF] ml-6'
                    )}
                  >
                    <p className="whitespace-pre-wrap">{msg.content}</p>
                    {msg.refinementApplied && (
                      <p className="mt-2 pt-2 border-t border-[#E4E7EC] dark:border-[#242A38] text-[11.5px] text-emerald-700 dark:text-emerald-400">
                        Updated brief: {msg.refinementApplied}
                      </p>
                    )}
                  </div>
                ))}

                {isRefining && (
                  <div className="rounded-lg px-3.5 py-2.5 text-xs border bg-white dark:bg-[#13151B] border-[#E4E7EC] dark:border-[#1E212B] text-[#667085] dark:text-[#8E96A8] flex items-center gap-2">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#5E83EA]" />
                    <span>Thinking...</span>
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>
            </section>
          </>
        )}
      </div>

      {/* Follow-up Composer matching exact reference box */}
      {session && (
        <form onSubmit={handleSubmit} className="px-5 pb-4 pt-2 shrink-0">
          <div className="rounded-xl border border-[#D0D5DD] dark:border-[#252935] bg-white dark:bg-[#0B0C10] focus-within:border-[#4668D6] dark:focus-within:border-[#5E83EA] transition-colors">
            <label htmlFor="agent-followup-input" className="sr-only">
              Ask a follow-up question or request a brief refinement
            </label>
            <textarea
              id="agent-followup-input"
              rows={2}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSubmit();
                }
              }}
              placeholder={session.brief ? 'Ask about the brief or request a change...' : 'Ask a follow-up...'}
              className="w-full bg-transparent px-3.5 pt-3 pb-1 text-[13.5px] text-[#101828] dark:text-[#F1F3F7] placeholder:text-[#98A2B3] dark:placeholder:text-[#788092] focus:outline-none resize-none"
            />
            <div className="flex items-center justify-end px-2.5 pb-2.5">
              <button
                type="submit"
                disabled={!draft.trim() || isRefining}
                aria-label="Send follow-up message"
                className="h-8 w-8 rounded-lg bg-[#4668D6] hover:bg-[#3A5AC4] dark:bg-[#5E83EA] dark:hover:bg-[#4D72DC] text-white inline-flex items-center justify-center disabled:opacity-45 disabled:pointer-events-none transition-colors cursor-pointer"
              >
                <ArrowUp className="h-4 w-4" />
              </button>
            </div>
          </div>
        </form>
      )}
    </div>
  );

  return (
    <>
      <aside
        className={cn(
          'hidden xl:block shrink-0 transition-[width] duration-200 overflow-hidden',
          collapsed ? 'w-0' : 'w-[340px]'
        )}
      >
        <div className="w-[340px] h-full">{panelBody}</div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 xl:hidden flex justify-end">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-50 w-[340px] max-w-[92vw] h-full">
            {panelBody}
          </aside>
        </div>
      )}
    </>
  );
}
