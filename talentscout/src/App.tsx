import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AgentTimelineStep,
  AppRoute,
  ClientAccount,
  ResearchRequirements,
  ResearchSession,
  WorkMode,
  WorkspaceSettings,
} from './types/research';
import {
  createClient,
  downloadBriefPdf,
  fetchWorkspaceData,
  formatTimeStamp,
  getSession,
  resumeRunStream,
  retryRun,
  saveSettings,
  sendChatMessage,
  sessionFromIndex,
  startRunStream,
  updateClient,
  type DraftPlanState,
  type ResumePayload,
  type RunStreamHandlers,
} from './services/researchApi';
import { briefFilename } from './lib/researchLogic';
import { LeftSidebar } from './components/layout/LeftSidebar';
import { TopHeader, type BreadcrumbItem } from './components/layout/TopHeader';
import { AgentPanel } from './components/layout/AgentPanel';
import { WorkspaceOverviewView } from './components/views/WorkspaceOverviewView';
import { ClientDetailView, ClientsDirectoryView, CreateClientModal } from './components/views/ClientsView';
import { NewResearchView } from './components/views/NewResearchView';
import { SettingsView } from './components/views/SettingsView';
import { ResearchWorkspaceView, type ResearchTab } from './components/research/ResearchWorkspaceView';
import type { EvidenceFocus } from './components/research/EvidenceExplorerTab';

const WORKSPACE_QUERY_KEY = ['talentscout-workspace'] as const;
type WorkspaceData = Awaited<ReturnType<typeof fetchWorkspaceData>>;

const RUNNING_STEP: AgentTimelineStep = { id: 'running', label: 'Agent working…', tool: 'LangGraph', status: 'running' };

function sanitizeWorkMode(raw: string): WorkMode {
  const normalized = (raw || '').toLowerCase();
  if (normalized.includes('remote')) return 'Remote';
  if (normalized.includes('onsite') || normalized.includes('on-site')) return 'Onsite';
  return 'Hybrid';
}

export default function App() {
  const queryClient = useQueryClient();
  const { data, error: loadError, refetch } = useQuery({ queryKey: WORKSPACE_QUERY_KEY, queryFn: fetchWorkspaceData });

  const [route, setRoute] = useState<AppRoute>({ view: 'overview' });
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [mobileLeftOpen, setMobileLeftOpen] = useState(false);
  const [mobileRightOpen, setMobileRightOpen] = useState(false);
  const [createClientOpen, setCreateClientOpen] = useState(false);
  const [agentError, setAgentError] = useState<string | null>(null);
  const [newResearchError, setNewResearchError] = useState<string | null>(null);
  const [activeDraftPlan, setActiveDraftPlan] = useState<DraftPlanState | null>(null);
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [starting, setStarting] = useState(false);
  const [chatting, setChatting] = useState(false);
  const [evidenceFocus, setEvidenceFocus] = useState<EvidenceFocus | null>(null);
  const streaming = useRef<Set<string>>(new Set());

  const clients = data?.clients ?? [];
  const sessions = data?.sessions ?? [];
  const settings = data?.settings;

  useEffect(() => {
    if (!settings) return;
    document.documentElement.classList.toggle('dark', settings.theme === 'dark');
  }, [settings?.theme]);

  const updateWorkspace = useCallback(
    (updater: (prev: WorkspaceData) => WorkspaceData) => {
      queryClient.setQueryData<WorkspaceData>(WORKSPACE_QUERY_KEY, (old) => (old ? updater(old) : old));
    },
    [queryClient]
  );

  /** Insert or replace a session; keeps chat messages if the incoming copy has none. */
  const upsertSession = useCallback(
    (next: ResearchSession) => {
      updateWorkspace((prev) => {
        const existing = prev.sessions.find((s) => s.id === next.id);
        const merged: ResearchSession = existing
          ? { ...existing, ...next, messages: next.messages?.length ? next.messages : existing.messages }
          : next;
        const others = prev.sessions.filter((s) => s.id !== next.id);
        return { ...prev, sessions: [merged, ...others] };
      });
    },
    [updateWorkspace]
  );

  const patchSession = useCallback(
    (id: string, patch: (s: ResearchSession) => ResearchSession) => {
      updateWorkspace((prev) => ({ ...prev, sessions: prev.sessions.map((s) => (s.id === id ? patch(s) : s)) }));
    },
    [updateWorkspace]
  );

  const activeSession = useMemo(
    () => (route.view === 'research' ? sessions.find((s) => s.id === route.sessionId) ?? null : null),
    [route, sessions]
  );

  const activeClient = useMemo(() => {
    if (route.view === 'client-detail') return clients.find((c) => c.id === route.clientId) ?? null;
    if (activeSession) return clients.find((c) => c.id === activeSession.clientId) ?? null;
    return null;
  }, [route, clients, activeSession]);

  // Lazy-load the full session when opened.
  useEffect(() => {
    if (!activeSession || activeSession.loaded || streaming.current.has(activeSession.id)) return;
    getSession(activeSession.id)
      .then(upsertSession)
      .catch((err) => setAgentError(err instanceof Error ? err.message : 'Could not load research.'));
  }, [activeSession?.id, activeSession?.loaded, upsertSession]);

  // A run that is executing without a local stream (e.g. after a page reload) is polled until it pauses.
  useEffect(() => {
    if (!activeSession || activeSession.status !== 'running' || streaming.current.has(activeSession.id)) return;
    const id = activeSession.id;
    const timer = window.setInterval(() => {
      getSession(id).then(upsertSession).catch(() => undefined);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [activeSession?.id, activeSession?.status, upsertSession]);

  useEffect(() => setEvidenceFocus(null), [activeSession?.id]);

  // ---------------- streaming helpers ----------------

  const streamHandlers = (getId: () => string | null): RunStreamHandlers => ({
    onActivity: (step) => {
      const id = getId();
      if (!id) return;
      patchSession(id, (s) => ({
        ...s,
        timeline: [...s.timeline.filter((t) => t.id !== step.id && t.status !== 'running' && t.status !== 'awaiting_input'), step, RUNNING_STEP],
      }));
    },
    onSession: (s) => upsertSession(s),
    onError: (msg) => setAgentError(msg),
  });

  const markRunning = (id: string) => {
    patchSession(id, (s) => ({
      ...s,
      status: 'running',
      errorMessage: null,
      pendingInterrupt: null,
      timeline: [...s.timeline.filter((t) => t.status !== 'awaiting_input' && t.status !== 'running'), RUNNING_STEP],
    }));
  };

  const startResearch = async (clientId: string, requirements: ResearchRequirements, rawRequest?: string) => {
    setStarting(true);
    setNewResearchError(null);
    setAgentError(null);
    let threadId: string | null = null;
    try {
      await startRunStream(
        { clientId, requirements, rawRequest, requirePlanApproval: settings?.requirePlanApproval ?? true, requireReview: true },
        {
          ...streamHandlers(() => threadId),
          onStarted: (tid) => {
            threadId = tid;
            streaming.current.add(tid);
            const now = new Date().toISOString();
            const client = clients.find((c) => c.id === clientId);
            upsertSession({
              ...sessionFromIndex({
                id: tid,
                clientId,
                clientName: client?.name,
                roleTitle: requirements.roleTitle,
                location: requirements.location,
                status: 'running',
                requirements,
                createdAt: now,
                updatedAt: now,
              }),
              timeline: [RUNNING_STEP],
              loaded: true,
            });
            setActiveDraftPlan(null);
            setStarting(false);
            setRoute({ view: 'research', sessionId: tid, tab: 'overview' });
          },
        }
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to start research.';
      if (threadId) setAgentError(msg);
      else setNewResearchError(msg);
    } finally {
      if (threadId) streaming.current.delete(threadId);
      setStarting(false);
    }
  };

  const resumeResearch = async (threadId: string, payload: ResumePayload) => {
    setAgentError(null);
    setBusy((b) => ({ ...b, [threadId]: true }));
    streaming.current.add(threadId);
    markRunning(threadId);
    try {
      const final = await resumeRunStream(threadId, payload, streamHandlers(() => threadId));
      if (final?.pendingInterrupt?.type === 'brief_review' || (final?.status === 'completed' && final.brief)) {
        setRoute({ view: 'research', sessionId: threadId, tab: 'brief' });
      }
    } catch (err) {
      setAgentError(err instanceof Error ? err.message : 'Unable to continue the run.');
      getSession(threadId).then(upsertSession).catch(() => undefined);
    } finally {
      streaming.current.delete(threadId);
      setBusy((b) => ({ ...b, [threadId]: false }));
    }
  };

  const retryResearch = async (threadId: string) => {
    setAgentError(null);
    setBusy((b) => ({ ...b, [threadId]: true }));
    markRunning(threadId);
    try {
      upsertSession(await retryRun(threadId));
    } catch (err) {
      setAgentError(err instanceof Error ? err.message : 'Retry failed.');
      getSession(threadId).then(upsertSession).catch(() => undefined);
    } finally {
      setBusy((b) => ({ ...b, [threadId]: false }));
    }
  };

  const sendMessage = async (threadId: string, message: string) => {
    setAgentError(null);
    setChatting(true);
    patchSession(threadId, (s) => ({
      ...s,
      messages: [...s.messages, { id: `usr-${Date.now()}`, role: 'user', content: message, timestamp: formatTimeStamp() }],
    }));
    try {
      const res = await sendChatMessage(threadId, message);
      upsertSession(res.session);
      if (res.refineStarted) setRoute({ view: 'research', sessionId: threadId, tab: 'overview' });
    } catch (err) {
      setAgentError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setChatting(false);
    }
  };

  const handleLaunchFromChatDraft = async (
    clientId: string,
    draft: DraftPlanState,
    transcript: { id: string; role: 'user' | 'assistant'; content: string }[]
  ) => {
    const currency = (['INR', 'USD', 'EUR', 'GBP', 'SGD'].includes(draft.currency) ? draft.currency : 'INR') as ResearchRequirements['currency'];
    const csmText = transcript.filter((t) => t.role === 'user').map((t) => t.content).join(' ');
    const requirements: ResearchRequirements = {
      roleTitle: draft.roleTitle,
      experienceBand: draft.experienceBand || 'Any',
      location: draft.location,
      workMode: sanitizeWorkMode(draft.workMode),
      currency,
      targetBudgetMin: draft.targetBudgetMin ?? undefined,
      targetBudgetMax: draft.targetBudgetMax ?? undefined,
      prioritySkills: draft.prioritySkills,
      competitors: draft.competitors,
      urgency: 'Standard (30-45d)',
      csmNotes: draft.csmNotes || csmText,
    };
    await startResearch(clientId, requirements, csmText);
  };

  // ---------------- clients & settings ----------------

  const handleCreateClient = async (payload: Omit<ClientAccount, 'id' | 'createdAt' | 'updatedAt'>) => {
    try {
      const created = await createClient(payload);
      updateWorkspace((prev) => ({ ...prev, clients: [created, ...prev.clients] }));
      setRoute({ view: 'client-detail', clientId: created.id });
    } catch (err) {
      setAgentError(err instanceof Error ? err.message : 'Could not create client.');
    }
  };

  const handleUpdateClient = async (updated: ClientAccount) => {
    updateWorkspace((prev) => ({ ...prev, clients: prev.clients.map((c) => (c.id === updated.id ? updated : c)) }));
    try {
      const saved = await updateClient(updated);
      updateWorkspace((prev) => ({ ...prev, clients: prev.clients.map((c) => (c.id === saved.id ? saved : c)) }));
    } catch (err) {
      setAgentError(err instanceof Error ? err.message : 'Could not save client.');
    }
  };

  const handleUpdateSettings = async (nextSettings: WorkspaceSettings) => {
    updateWorkspace((prev) => ({ ...prev, settings: nextSettings }));
    try {
      const saved = await saveSettings(nextSettings);
      updateWorkspace((prev) => ({ ...prev, settings: saved }));
    } catch (err) {
      setAgentError(err instanceof Error ? err.message : 'Could not save settings.');
    }
  };

  const handleToggleTheme = () => {
    if (!settings) return;
    void handleUpdateSettings({ ...settings, theme: settings.theme === 'dark' ? 'light' : 'dark' });
  };

  const handleExportBrief = (session: ResearchSession) => {
    const clientName = clients.find((c) => c.id === session.clientId)?.name ?? session.clientName ?? 'client';
    downloadBriefPdf(session.id, briefFilename(session, clientName), session.brief, {
      clientName,
      roleTitle: session.roleTitle,
      location: session.location,
    }).catch((err) => setAgentError(err instanceof Error ? err.message : 'PDF download failed.'));
  };

  const breadcrumbs: BreadcrumbItem[] = useMemo(() => {
    switch (route.view) {
      case 'overview':
        return [{ label: 'Workspace' }, { label: 'Overview' }];
      case 'all-research':
        return [{ label: 'Workspace', onClick: () => setRoute({ view: 'overview' }) }, { label: 'All research' }];
      case 'clients':
        return [{ label: 'Workspace', onClick: () => setRoute({ view: 'overview' }) }, { label: 'Client accounts' }];
      case 'client-detail':
        return [{ label: 'Clients', onClick: () => setRoute({ view: 'clients' }) }, { label: activeClient?.name ?? 'Account' }];
      case 'new-research':
        return [{ label: 'Workspace', onClick: () => setRoute({ view: 'overview' }) }, { label: 'New research' }];
      case 'research':
        return [
          { label: 'Clients', onClick: () => setRoute({ view: 'clients' }) },
          ...(activeClient
            ? [{ label: activeClient.name, onClick: () => setRoute({ view: 'client-detail', clientId: activeClient.id }) }]
            : []),
          { label: activeSession?.roleTitle ?? 'Market research' },
        ];
      case 'settings':
        return [{ label: 'Workspace', onClick: () => setRoute({ view: 'overview' }) }, { label: 'Settings' }];
    }
  }, [route, activeClient, activeSession]);

  if (loadError && !data) {
    return (
      <div className="h-screen w-screen flex flex-col items-center justify-center gap-3 bg-white dark:bg-[#0A0B0E] text-sm text-[#667085] px-6 text-center">
        <p className="text-[#101828] dark:text-white font-medium">Could not reach the TalentScout backend.</p>
        <p className="max-w-lg">{loadError instanceof Error ? loadError.message : String(loadError)}</p>
        <button type="button" onClick={() => refetch()} className="px-3 py-1.5 rounded-md border border-[#D0D5DD] text-xs cursor-pointer">
          Try again
        </button>
      </div>
    );
  }

  if (!settings) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-white dark:bg-[#0A0B0E] text-sm text-[#667085]">
        Loading TalentScout workspace...
      </div>
    );
  }

  const sessionBusy = activeSession ? Boolean(busy[activeSession.id]) || activeSession.status === 'running' : false;

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-white dark:bg-[#0A0B0E] text-[#101828] dark:text-[#F1F3F7]">
      <LeftSidebar
        clients={clients}
        sessions={sessions}
        settings={settings}
        route={route}
        collapsed={leftCollapsed}
        mobileOpen={mobileLeftOpen}
        onNavigate={(next) => {
          setAgentError(null);
          setNewResearchError(null);
          setRoute(next);
        }}
        onToggleCollapse={() => setLeftCollapsed((v) => !v)}
        onCloseMobile={() => setMobileLeftOpen(false)}
        onOpenCreateClient={() => setCreateClientOpen(true)}
        onToggleTheme={handleToggleTheme}
      />

      <div className="flex-1 min-w-0 flex flex-col h-full">
        <TopHeader
          breadcrumbs={breadcrumbs}
          leftCollapsed={leftCollapsed}
          rightCollapsed={rightCollapsed}
          showExport={Boolean(activeSession?.brief)}
          onExpandLeft={() => setLeftCollapsed(false)}
          onOpenMobileLeft={() => setMobileLeftOpen(true)}
          onExpandRight={() => setRightCollapsed(false)}
          onOpenMobileRight={() => setMobileRightOpen(true)}
          onExport={activeSession ? () => handleExportBrief(activeSession) : undefined}
        />

        <main className="flex-1 overflow-y-auto bg-white dark:bg-[#06070A]">
          {(route.view === 'overview' || route.view === 'all-research') && (
            <WorkspaceOverviewView
              mode={route.view}
              userName={settings.userName}
              clients={clients}
              sessions={sessions}
              onNavigate={setRoute}
              onOpenCreateClient={() => setCreateClientOpen(true)}
            />
          )}

          {route.view === 'clients' && (
            <ClientsDirectoryView clients={clients} sessions={sessions} onNavigate={setRoute} onOpenCreateClient={() => setCreateClientOpen(true)} />
          )}

          {route.view === 'client-detail' && activeClient && (
            <ClientDetailView
              client={activeClient}
              sessions={sessions.filter((s) => s.clientId === activeClient.id)}
              onNavigate={setRoute}
              onUpdateClient={handleUpdateClient}
            />
          )}

          {route.view === 'new-research' && (
            <NewResearchView
              clients={clients}
              memories={settings.memories}
              preselectedClientId={route.preselectedClientId}
              isSubmitting={starting}
              submitError={newResearchError}
              onDraftPlanChange={setActiveDraftPlan}
              onLaunchFromDraft={handleLaunchFromChatDraft}
              onCreateResearch={(clientId, requirements) => startResearch(clientId, requirements)}
              onCancel={() => setRoute({ view: 'overview' })}
              onAddClient={() => setRoute({ view: 'clients' })}
            />
          )}

          {route.view === 'research' && activeSession && (
            <ResearchWorkspaceView
              session={activeSession}
              client={activeClient}
              activeTab={(route.tab ?? (activeSession.brief ? 'brief' : 'overview')) as ResearchTab}
              isDark={settings.theme === 'dark'}
              isBusy={sessionBusy}
              evidenceFocus={evidenceFocus}
              onChangeTab={(tab) => setRoute({ view: 'research', sessionId: activeSession.id, tab })}
              onResume={resumeResearch}
              onRetry={retryResearch}
              onExportPdf={handleExportBrief}
              onShowEvidence={setEvidenceFocus}
            />
          )}

          {route.view === 'settings' && <SettingsView settings={settings} clients={clients} onUpdateSettings={handleUpdateSettings} />}
        </main>
      </div>

      <AgentPanel
        session={activeSession}
        client={activeClient}
        activeDraftPlan={activeDraftPlan}
        collapsed={rightCollapsed}
        mobileOpen={mobileRightOpen}
        isBusy={sessionBusy}
        isRefining={chatting}
        agentError={agentError}
        onToggleCollapse={() => setRightCollapsed((v) => !v)}
        onCloseMobile={() => setMobileRightOpen(false)}
        onResume={resumeResearch}
        onRetryExecution={retryResearch}
        onSendMessage={sendMessage}
        onDismissError={() => setAgentError(null)}
        onStartNewResearch={() => {
          setMobileRightOpen(false);
          setRoute({ view: 'new-research' });
        }}
      />

      <CreateClientModal open={createClientOpen} onClose={() => setCreateClientOpen(false)} onCreateClient={handleCreateClient} />
    </div>
  );
}
