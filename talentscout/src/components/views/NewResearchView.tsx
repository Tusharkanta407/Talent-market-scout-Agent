import React, { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  AlertCircle,
  ArrowUp,
  Check,
  Loader2,
  Play,
  Sparkles,
} from 'lucide-react';
import type {
  ClientAccount,
  CurrencyCode,
  MemoryItem,
  ResearchRequirements,
  WorkMode,
} from '../../types/research';
import {
  requestDraftPlanChat,
  type DraftPlanState,
} from '../../services/researchApi';
import { formatCompensation, parseCommaList } from '../../lib/researchLogic';
import {
  Button,
  FieldError,
  FieldLabel,
  Input,
  Select,
  Textarea,
} from '../ui/primitives';
import { cn } from '../../lib/utils';

const newResearchSchema = z.object({
  clientId: z.string().min(1, 'Select a client account.'),
  roleTitle: z.string().trim().min(2, 'Role title is required (e.g. SDE-1 Backend Engineer).'),
  experienceBand: z.enum(['Any', '0–2 yrs', '2–5 yrs', '5–8 yrs', '8+ yrs']),
  location: z.string().trim().min(2, 'Target hiring location is required.'),
  workMode: z.enum(['Onsite', 'Hybrid', 'Remote']),
  currency: z.enum(['INR', 'USD', 'EUR', 'GBP', 'SGD']),
  targetBudgetMin: z.string().optional(),
  targetBudgetMax: z.string().optional(),
  prioritySkillsText: z.string().trim().optional(),
  competitorsText: z.string().trim().optional(),
  urgency: z.enum(['Standard (30-45d)', 'High (15-30d)', 'Critical (<15d)']),
  csmNotes: z.string().trim().optional(),
});

type NewResearchFormValues = z.infer<typeof newResearchSchema>;

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

interface NewResearchViewProps {
  clients: ClientAccount[];
  memories: MemoryItem[];
  preselectedClientId?: string;
  isSubmitting: boolean;
  submitError: string | null;
  onDraftPlanChange: (draft: DraftPlanState | null) => void;
  onLaunchFromDraft: (
    clientId: string,
    draft: DraftPlanState,
    transcript: ChatTurn[]
  ) => Promise<void>;
  onCreateResearch: (clientId: string, requirements: ResearchRequirements) => Promise<void>;
  onCancel: () => void;
  onAddClient: () => void;
}

export function NewResearchView({
  clients,
  memories,
  preselectedClientId,
  isSubmitting,
  submitError,
  onDraftPlanChange,
  onLaunchFromDraft,
  onCreateResearch,
  onCancel,
  onAddClient,
}: NewResearchViewProps) {
  const initialClient = clients.find((c) => c.id === preselectedClientId) ?? clients[0];

  const [mode, setMode] = useState<'chat' | 'form'>('chat');
  const [selectedClientId, setSelectedClientId] = useState<string>(initialClient?.id ?? '');
  const [chatInput, setChatInput] = useState('');
  const [isDrafting, setIsDrafting] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [draftPlan, setDraftPlan] = useState<DraftPlanState | null>(null);
  const [quickReplies, setQuickReplies] = useState<string[]>([]);
  const [messages, setMessages] = useState<ChatTurn[]>([
    {
      id: 'intro-1',
      role: 'assistant',
      content: `Tell me the hiring requirement for ${initialClient?.name ?? 'your client'} — role, location, experience level, budget, or competitors — and I'll draft the search plan right here in chat.`,
    },
  ]);

  const chatBottomRef = useRef<HTMLDivElement>(null);
  const selectedClient = clients.find((c) => c.id === selectedClientId) ?? clients[0];

  useEffect(() => {
    onDraftPlanChange(draftPlan);
  }, [draftPlan, onDraftPlanChange]);

  useEffect(() => {
    return () => onDraftPlanChange(null);
  }, [onDraftPlanChange]);

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isDrafting, draftPlan]);

  const sendChatMessage = async (textOverride?: string) => {
    const content = (textOverride ?? chatInput).trim();
    if (!content || isDrafting) return;

    const userTurn: ChatTurn = {
      id: `u-${Date.now()}`,
      role: 'user',
      content,
    };

    const nextHistory = [...messages, userTurn];
    setMessages(nextHistory);
    setChatInput('');
    setChatError(null);
    setIsDrafting(true);

    try {
      const response = await requestDraftPlanChat({
        client: selectedClient,
        messages: nextHistory.map((m) => ({ role: m.role, content: m.content })),
        currentDraft: draftPlan,
        memories,
      });

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: response.reply,
        },
      ]);
      setDraftPlan(response.draft);
      if (Array.isArray(response.quickReplies) && response.quickReplies.length > 0) {
        setQuickReplies(response.quickReplies);
      }
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to draft plan right now.');
    } finally {
      setIsDrafting(false);
    }
  };

  // Structured Form setup (optional secondary tab)
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<NewResearchFormValues>({
    resolver: zodResolver(newResearchSchema),
    defaultValues: {
      clientId: initialClient?.id ?? '',
      roleTitle: '',
      experienceBand: '2–5 yrs',
      location: initialClient?.preferredLocations[0] ?? '',
      workMode: initialClient?.defaultWorkMode ?? 'Hybrid',
      currency: initialClient?.preferredCurrency ?? 'INR',
      targetBudgetMin: '',
      targetBudgetMax: '',
      prioritySkillsText: '',
      competitorsText: initialClient?.knownCompetitors.slice(0, 4).join(', ') ?? '',
      urgency: 'High (15-30d)',
      csmNotes: '',
    },
  });

  const watchedClientId = watch('clientId');
  const watchedCurrency = watch('currency');

  useEffect(() => {
    const selected = clients.find((c) => c.id === watchedClientId);
    if (!selected) return;
    setValue('currency', selected.preferredCurrency);
    setValue('workMode', selected.defaultWorkMode);
    if (selected.preferredLocations[0]) {
      setValue('location', selected.preferredLocations[0]);
    }
    setValue('competitorsText', selected.knownCompetitors.slice(0, 5).join(', '));
  }, [watchedClientId, clients, setValue]);

  const budgetUnit = watchedCurrency === 'INR' ? 'LPA' : `${watchedCurrency}k`;

  const onFormSubmit = async (values: NewResearchFormValues) => {
    const minNum = values.targetBudgetMin ? Number(values.targetBudgetMin) : undefined;
    const maxNum = values.targetBudgetMax ? Number(values.targetBudgetMax) : undefined;

    const requirements: ResearchRequirements = {
      roleTitle: values.roleTitle,
      experienceBand: values.experienceBand,
      location: values.location,
      workMode: values.workMode as WorkMode,
      currency: values.currency as CurrencyCode,
      targetBudgetMin: Number.isFinite(minNum) ? minNum : undefined,
      targetBudgetMax: Number.isFinite(maxNum) ? maxNum : undefined,
      prioritySkills: parseCommaList(values.prioritySkillsText ?? ''),
      competitors: parseCommaList(values.competitorsText ?? ''),
      urgency: values.urgency,
      csmNotes: values.csmNotes?.trim() || '',
    };

    await onCreateResearch(values.clientId, requirements);
  };

  if (clients.length === 0) {
    return (
      <div className="h-full flex items-center justify-center px-5">
        <div className="max-w-[420px] text-center">
          <h1 className="text-[20px] font-semibold text-[#101828] dark:text-white">Add a client first</h1>
          <p className="mt-2 text-[13.5px] text-[#667085] dark:text-[#8E96A8]">
            Research runs belong to a client account. Create one with its locations, currency and competitors, then
            come back to start research.
          </p>
          <Button variant="primary" onClick={onAddClient} className="mt-5">
            Go to client accounts
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col max-w-[880px] mx-auto px-5 sm:px-8 pt-5 pb-4">
      {/* Top header + mode toggle */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 border-b border-[#E4E7EC] dark:border-[#1E212B] shrink-0">
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight text-[#101828] dark:text-white leading-tight">
            Draft research plan
          </h1>
          <p className="mt-1 text-[13.5px] text-[#667085] dark:text-[#8E96A8]">
            Describe the hiring need in chat or use the form. The agent asks if anything is unclear and shows its search plan before running.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Research drafting mode"
          className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#F1F3F6] dark:bg-[#12151D] border border-[#E4E7EC] dark:border-[#232733] self-start sm:self-auto shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'chat'}
            onClick={() => setMode('chat')}
            className={cn(
              'px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer',
              mode === 'chat'
                ? 'bg-white dark:bg-[#1E2433] text-[#101828] dark:text-white'
                : 'text-[#667085] dark:text-[#8E96A8]'
            )}
          >
            Chat drafter
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'form'}
            onClick={() => setMode('form')}
            className={cn(
              'px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer',
              mode === 'form'
                ? 'bg-white dark:bg-[#1E2433] text-[#101828] dark:text-white'
                : 'text-[#667085] dark:text-[#8E96A8]'
            )}
          >
            Structured form
          </button>
        </div>
      </div>

      {mode === 'chat' ? (
        <div className="flex-1 min-h-0 flex flex-col pt-4">
          {/* Client context bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 shrink-0">
            <div className="flex items-center gap-2">
              <span className="text-xs text-[#667085] dark:text-[#8E96A8]">Client:</span>
              <div className="inline-flex flex-wrap items-center gap-1.5">
                {clients.map((c) => {
                  const active = c.id === selectedClientId;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedClientId(c.id)}
                      className={cn(
                        'px-2.5 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer',
                        active
                          ? 'bg-[#EEF2FF] text-[#2F4AB2] border-[#C7D2FE] dark:bg-[#182034] dark:text-white dark:border-[#394D7C]'
                          : 'bg-transparent text-[#475467] border-[#E4E7EC] hover:border-[#B9C4D8] dark:text-[#98A1B2] dark:border-[#232733] dark:hover:border-[#384056]'
                      )}
                    >
                      {c.name}
                    </button>
                  );
                })}
              </div>
            </div>

            {selectedClient && (
              <span className="text-xs text-[#667085] dark:text-[#788092]">
                {selectedClient.preferredCurrency} · {selectedClient.defaultWorkMode} ·{' '}
                {selectedClient.preferredLocations[0]}
              </span>
            )}
          </div>

          {/* Scrollable Chat Thread + Live Draft Plan Card */}
          <div className="flex-1 overflow-y-auto pr-1 space-y-4 pb-4">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={cn(
                  'flex',
                  msg.role === 'user' ? 'justify-end' : 'justify-start'
                )}
              >
                <div
                  className={cn(
                    'max-w-[85%] rounded-xl px-4 py-3 text-[13.5px] leading-relaxed',
                    msg.role === 'user'
                      ? 'bg-[#4668D6] dark:bg-[#5E83EA] text-white'
                      : 'bg-[#F8F9FB] dark:bg-[#12141B] border border-[#E4E7EC] dark:border-[#222633] text-[#101828] dark:text-[#ECEEF2]'
                  )}
                >
                  <p className="whitespace-pre-wrap">{msg.content}</p>
                </div>
              </div>
            ))}

            {isDrafting && (
              <div className="flex justify-start">
                <div className="rounded-xl px-4 py-3 text-xs bg-[#F8F9FB] dark:bg-[#12141B] border border-[#E4E7EC] dark:border-[#222633] text-[#667085] dark:text-[#98A1B2] flex items-center gap-2">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#5E83EA]" />
                  <span>Updating the request...</span>
                </div>
              </div>
            )}

            {/* Interactive Drafted Plan Card right inside chat */}
            {draftPlan && (
              <section
                aria-label="Drafted search plan"
                className="rounded-xl border border-[#C7D2FE] dark:border-[#32436B] bg-[#F8FAFF] dark:bg-[#0D1018] p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E4E7EC] dark:border-[#1E2436]">
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wider text-[#4668D6] dark:text-[#7B9CF2]">
                      Draft search plan · {selectedClient?.name}
                    </p>
                    <h2 className="text-[16px] font-semibold text-[#101828] dark:text-white mt-0.5">
                      {draftPlan.roleTitle}
                    </h2>
                    <p className="text-xs text-[#667085] dark:text-[#8E96A8] mt-0.5">
                      {[draftPlan.location, draftPlan.experienceBand, draftPlan.workMode].filter(Boolean).join(' · ')}
                      {draftPlan.targetBudgetMin || draftPlan.targetBudgetMax
                        ? ` · ${
                            draftPlan.targetBudgetMin
                              ? formatCompensation(
                                  draftPlan.targetBudgetMin,
                                  (draftPlan.currency as CurrencyCode) || 'INR'
                                )
                              : ''
                          }${
                            draftPlan.targetBudgetMax
                              ? `–${formatCompensation(
                                  draftPlan.targetBudgetMax,
                                  (draftPlan.currency as CurrencyCode) || 'INR'
                                )}`
                              : ''
                          }`
                        : ''}
                    </p>
                  </div>

                  <Button
                    variant="primary"
                    size="sm"
                    disabled={isSubmitting || isDrafting}
                    onClick={() =>
                      onLaunchFromDraft(selectedClientId, draftPlan, messages)
                    }
                    className="h-9 px-4"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Running research...</span>
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5" />
                        <span>Start research</span>
                      </>
                    )}
                  </Button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="space-y-1">
                    <p className="font-medium text-[#101828] dark:text-[#ECEEF2]">Priority skills</p>
                    <p className="text-[#475467] dark:text-[#A1A9B8]">{draftPlan.prioritySkills.join(', ') || '—'}</p>
                  </div>
                  <div className="space-y-1">
                    <p className="font-medium text-[#101828] dark:text-[#ECEEF2]">Competitors to compare</p>
                    <p className="text-[#475467] dark:text-[#A1A9B8]">{draftPlan.competitors.join(', ') || '—'}</p>
                  </div>
                </div>

                <p className="pt-2 border-t border-[#E4E7EC] dark:border-[#1E2436] text-xs text-[#667085] dark:text-[#8E96A8]">
                  Next: the agent checks whether anything is ambiguous, then drafts search queries across Adzuna, JSearch and
                  Google Jobs for you to approve.
                </p>
              </section>
            )}

            {(chatError || submitError) && (
              <div
                role="alert"
                className="rounded-lg border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-950/25 p-3 text-xs text-red-800 dark:text-red-300 flex items-start gap-2"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{chatError || submitError}</span>
              </div>
            )}

            <div ref={chatBottomRef} />
          </div>

          {/* Quick prompt chips + Chat Composer */}
          <div className="pt-2 space-y-2.5 shrink-0">
            {quickReplies.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {quickReplies.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    disabled={isDrafting}
                    onClick={() => void sendChatMessage(chip)}
                    className="px-3 py-1.5 rounded-lg text-xs text-[#344054] dark:text-[#C5CCD9] bg-[#F1F3F6] hover:bg-[#E4E8F0] dark:bg-[#131620] dark:hover:bg-[#1A1F2E] border border-[#E4E7EC] dark:border-[#242938] transition-colors text-left cursor-pointer disabled:opacity-50"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendChatMessage();
              }}
              className="rounded-xl border border-[#D0D5DD] dark:border-[#262B38] bg-white dark:bg-[#0B0C10] focus-within:border-[#4668D6] dark:focus-within:border-[#5E83EA] transition-colors"
            >
              <label htmlFor="plan-drafter-chat" className="sr-only">
                Describe your hiring research requirement
              </label>
              <textarea
                id="plan-drafter-chat"
                rows={2}
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void sendChatMessage();
                  }
                }}
                placeholder="Describe role, location, skills, budget, or ask to adjust the drafted plan..."
                className="w-full bg-transparent px-4 pt-3 pb-1 text-[14px] text-[#101828] dark:text-[#F1F3F7] placeholder:text-[#98A2B3] dark:placeholder:text-[#788092] focus:outline-none resize-none"
              />
              <div className="flex items-center justify-between px-3 pb-2.5">
                <span className="text-[11.5px] text-[#98A2B3] dark:text-[#666E7F]">
                  {draftPlan ? 'Keep chatting to refine queries, or approve above' : 'Press Enter to draft plan'}
                </span>
                <button
                  type="submit"
                  disabled={!chatInput.trim() || isDrafting}
                  aria-label="Send plan message"
                  className="h-8 w-8 rounded-lg bg-[#4668D6] hover:bg-[#3A5AC4] dark:bg-[#5E83EA] dark:hover:bg-[#4D72DC] text-white inline-flex items-center justify-center disabled:opacity-45 disabled:pointer-events-none transition-colors cursor-pointer"
                >
                  <ArrowUp className="h-4 w-4" />
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : (
        /* Optional Structured Form Tab */
        <div className="flex-1 overflow-y-auto pt-5 pb-6">
          {submitError && (
            <div
              role="alert"
              className="mb-4 rounded-lg border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-950/25 p-3.5 text-xs text-red-800 dark:text-red-300 flex items-start gap-2.5"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{submitError}</span>
            </div>
          )}

          <form
            onSubmit={handleSubmit(onFormSubmit)}
            noValidate
            className="rounded-xl border border-[#E4E7EC] dark:border-[#232733] bg-white dark:bg-[#0B0C10] p-6 space-y-5"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <FieldLabel htmlFor="nr-client" required>
                  Client account
                </FieldLabel>
                <Select id="nr-client" {...register('clientId')}>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.industry})
                    </option>
                  ))}
                </Select>
                <FieldError message={errors.clientId?.message} />
              </div>

              <div>
                <FieldLabel htmlFor="nr-role" required>
                  Role title
                </FieldLabel>
                <Input
                  id="nr-role"
                  placeholder="e.g. Senior Backend Engineer (Go)"
                  {...register('roleTitle')}
                />
                <FieldError message={errors.roleTitle?.message} />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <FieldLabel htmlFor="nr-location" required>
                  Target location
                </FieldLabel>
                <Input id="nr-location" placeholder="e.g. Bangalore" {...register('location')} />
                <FieldError message={errors.location?.message} />
              </div>

              <div>
                <FieldLabel htmlFor="nr-exp" required>
                  Experience band
                </FieldLabel>
                <Select id="nr-exp" {...register('experienceBand')}>
                  <option value="Any">Any / not sure yet</option>
                  <option value="0–2 yrs">0–2 yrs (Entry / SDE-1)</option>
                  <option value="2–5 yrs">2–5 yrs (Mid-level)</option>
                  <option value="5–8 yrs">5–8 yrs (Senior)</option>
                  <option value="8+ yrs">8+ yrs (Staff / Principal)</option>
                </Select>
              </div>

              <div>
                <FieldLabel htmlFor="nr-workmode" required>
                  Work mode
                </FieldLabel>
                <Select id="nr-workmode" {...register('workMode')}>
                  <option value="Onsite">Onsite</option>
                  <option value="Hybrid">Hybrid</option>
                  <option value="Remote">Remote</option>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <div>
                <FieldLabel htmlFor="nr-currency" required>
                  Currency
                </FieldLabel>
                <Select id="nr-currency" {...register('currency')}>
                  <option value="INR">INR (₹ LPA)</option>
                  <option value="USD">USD ($k)</option>
                  <option value="EUR">EUR (€k)</option>
                  <option value="GBP">GBP (£k)</option>
                  <option value="SGD">SGD (S$k)</option>
                </Select>
              </div>

              <div>
                <FieldLabel htmlFor="nr-bmin">Target min ({budgetUnit})</FieldLabel>
                <Input
                  id="nr-bmin"
                  type="number"
                  step="0.5"
                  placeholder={watchedCurrency === 'INR' ? '14' : '150'}
                  {...register('targetBudgetMin')}
                />
              </div>

              <div>
                <FieldLabel htmlFor="nr-bmax">Target max ({budgetUnit})</FieldLabel>
                <Input
                  id="nr-bmax"
                  type="number"
                  step="0.5"
                  placeholder={watchedCurrency === 'INR' ? '22' : '200'}
                  {...register('targetBudgetMax')}
                />
              </div>

              <div>
                <FieldLabel htmlFor="nr-urgency" required>
                  Hiring urgency
                </FieldLabel>
                <Select id="nr-urgency" {...register('urgency')}>
                  <option value="Standard (30-45d)">Standard (30–45d)</option>
                  <option value="High (15-30d)">High (15–30d)</option>
                  <option value="Critical (<15d)">Critical (&lt;15d)</option>
                </Select>
              </div>
            </div>

            <div>
              <FieldLabel htmlFor="nr-skills">
                Priority skills (comma-separated, optional)
              </FieldLabel>
              <Input
                id="nr-skills"
                placeholder="Python, SQL, REST APIs, Docker"
                {...register('prioritySkillsText')}
              />
              <FieldError message={errors.prioritySkillsText?.message} />
            </div>

            <div>
              <FieldLabel htmlFor="nr-competitors">Competitor benchmark list</FieldLabel>
              <Input
                id="nr-competitors"
                placeholder="Uber, Swiggy, Flipkart, Razorpay"
                {...register('competitorsText')}
              />
            </div>

            <div>
              <FieldLabel htmlFor="nr-notes">CSM context &amp; hiring manager notes</FieldLabel>
              <Textarea
                id="nr-notes"
                rows={3}
                placeholder="Share headcount target, team context, or specific compensation questions..."
                {...register('csmNotes')}
              />
            </div>

            <div className="pt-4 border-t border-[#E4E7EC] dark:border-[#1E212B] flex items-center justify-between gap-3">
              <Button variant="outline" onClick={onCancel} disabled={isSubmitting}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={isSubmitting}>
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Generating search plan...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    <span>Draft search plan</span>
                  </>
                )}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
