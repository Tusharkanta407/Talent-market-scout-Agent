import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Moon,
  PanelLeftClose,
  Plus,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import type {
  AppRoute,
  ClientAccount,
  ResearchSession,
  ResearchStatus,
  WorkspaceSettings,
} from '../../types/research';
import { hasBrief } from '../../types/research';
import { cn } from '../../lib/utils';

interface LeftSidebarProps {
  clients: ClientAccount[];
  sessions: ResearchSession[];
  settings: WorkspaceSettings;
  route: AppRoute;
  collapsed: boolean;
  mobileOpen: boolean;
  onNavigate: (route: AppRoute) => void;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
  onOpenCreateClient: () => void;
  onToggleTheme: () => void;
}

const STATUS_DOT_CLASS: Record<ResearchStatus, { dot: string; label: string }> = {
  completed: { dot: 'bg-emerald-500', label: 'Completed' },
  running: { dot: 'bg-[#5E83EA]', label: 'Running' },
  awaiting_input: { dot: 'bg-amber-500', label: 'Awaiting input' },
  failed: { dot: 'bg-red-500', label: 'Failed' },
  cancelled: { dot: 'bg-slate-400', label: 'Cancelled' },
};

export function LeftSidebar({
  clients,
  sessions,
  settings,
  route,
  collapsed,
  mobileOpen,
  onNavigate,
  onToggleCollapse,
  onCloseMobile,
  onOpenCreateClient,
  onToggleTheme,
}: LeftSidebarProps) {
  const [expandedClients, setExpandedClients] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    if (clients[0]) initial[clients[0].id] = true;
    return initial;
  });

  const toggleClient = (clientId: string) => {
    setExpandedClients((prev) => ({ ...prev, [clientId]: !prev[clientId] }));
  };

  const handleNav = (nextRoute: AppRoute) => {
    onNavigate(nextRoute);
    onCloseMobile();
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#F8F9FB] dark:bg-[#0B0C10] border-r border-[#E4E7EC] dark:border-[#1E212B] select-none">
      {/* Joveo Brand Header */}
      <div className="flex h-14 items-center justify-between px-4 shrink-0">
        <button
          type="button"
          onClick={() => handleNav({ view: 'overview' })}
          aria-label="Joveo home"
          className="flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5E83EA] rounded-md cursor-pointer"
        >
          <span className="inline-flex items-center justify-center rounded-md bg-white px-2.5 py-1 dark:bg-white shadow-2xs">
            <img
              src="/assets/aistudio/image_86382dc3.png"
              alt="Joveo"
              referrerPolicy="no-referrer"
              className="h-7 w-auto object-contain"
            />
          </span>
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Collapse sidebar"
            className="hidden lg:inline-flex h-7 w-7 items-center justify-center rounded-md text-[#667085] hover:text-[#101828] hover:bg-[#ECEFF4] dark:text-[#6E7687] dark:hover:text-[#F1F3F7] dark:hover:bg-[#171A23] transition-colors cursor-pointer"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="lg:hidden inline-flex h-7 w-7 items-center justify-center rounded-md text-[#667085] hover:text-[#101828] dark:text-[#7D8597] dark:hover:text-[#F1F3F7] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Prominent + New research button matching reference */}
      <div className="px-3.5 pt-1 pb-4">
        <button
          type="button"
          onClick={() => handleNav({ view: 'new-research' })}
          className={cn(
            'w-full h-10 px-3 rounded-lg text-[13.5px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors duration-150 whitespace-nowrap cursor-pointer border',
            route.view === 'new-research'
              ? 'bg-[#4668D6] dark:bg-[#5E83EA] text-white border-transparent'
              : 'bg-[#EEF2FF] hover:bg-[#E0E7FF] text-[#2F4AB2] border-[#C7D2FE] dark:bg-[#121622] dark:hover:bg-[#181E30] dark:text-[#F1F4FA] dark:border-[#394D7C]'
          )}
        >
          <Plus className="h-4 w-4 shrink-0" />
          <span>New research</span>
        </button>
      </div>

      {/* Scrollable Navigation matching exact screenshot typography & hierarchy */}
      <nav aria-label="Workspace navigation" className="flex-1 overflow-y-auto px-3 space-y-6">
        {/* WORKSPACE section */}
        <div>
          <p className="px-2.5 pb-2 text-[11px] font-medium tracking-wider text-[#667085] dark:text-[#666E7F] uppercase">
            Workspace
          </p>
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => handleNav({ view: 'overview' })}
              className={cn(
                'w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-[14px] transition-colors whitespace-nowrap cursor-pointer text-left',
                route.view === 'overview'
                  ? 'bg-[#EAEFF7] text-[#101828] font-medium dark:bg-[#181E2E] dark:text-white'
                  : 'text-[#344054] hover:bg-[#EFEFF3] hover:text-[#101828] dark:text-[#DCE0E8] dark:hover:bg-[#141720] dark:hover:text-white'
              )}
            >
              <span>Overview</span>
            </button>

            <button
              type="button"
              onClick={() => handleNav({ view: 'all-research' })}
              className={cn(
                'w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-[14px] transition-colors whitespace-nowrap cursor-pointer text-left',
                route.view === 'all-research'
                  ? 'bg-[#EAEFF7] text-[#101828] font-medium dark:bg-[#181E2E] dark:text-white'
                  : 'text-[#344054] hover:bg-[#EFEFF3] hover:text-[#101828] dark:text-[#DCE0E8] dark:hover:bg-[#141720] dark:hover:text-white'
              )}
            >
              <span>All research</span>
              <span className="text-[11px] font-mono tabular-nums text-[#667085] dark:text-[#666E7F]">
                {sessions.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleNav({ view: 'clients' })}
              className={cn(
                'w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-[14px] transition-colors whitespace-nowrap cursor-pointer text-left',
                route.view === 'clients'
                  ? 'bg-[#EAEFF7] text-[#101828] font-medium dark:bg-[#181E2E] dark:text-white'
                  : 'text-[#344054] hover:bg-[#EFEFF3] hover:text-[#101828] dark:text-[#DCE0E8] dark:hover:bg-[#141720] dark:hover:text-white'
              )}
            >
              <span>Client accounts</span>
              <span className="text-[11px] font-mono tabular-nums text-[#667085] dark:text-[#666E7F]">
                {clients.length}
              </span>
            </button>
          </div>
        </div>

        {/* CLIENT ACCOUNTS section */}
        <div>
          <p className="px-2.5 pb-2 text-[11px] font-medium tracking-wider text-[#667085] dark:text-[#666E7F] uppercase">
            Client accounts
          </p>
          <div className="space-y-1">
            {clients.map((client) => {
              const clientSessions = sessions.filter((s) => s.clientId === client.id);
              const isExpanded = Boolean(expandedClients[client.id]);
              const isClientActive =
                (route.view === 'client-detail' && route.clientId === client.id) ||
                (route.view === 'research' &&
                  clientSessions.some((s) => s.id === route.sessionId));

              return (
                <div key={client.id}>
                  <div
                    className={cn(
                      'flex items-center rounded-lg transition-colors',
                      isClientActive
                        ? 'bg-[#E9EEF7] dark:bg-[#181E2E]'
                        : 'hover:bg-[#EFEFF3] dark:hover:bg-[#141720]'
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => toggleClient(client.id)}
                      aria-expanded={isExpanded}
                      aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${client.name} sessions`}
                      className="h-9 w-7 inline-flex items-center justify-center text-[#667085] dark:text-[#8E96A8] hover:text-[#101828] dark:hover:text-white shrink-0 cursor-pointer"
                    >
                      {isExpanded ? (
                        <ChevronDown className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setExpandedClients((prev) => ({ ...prev, [client.id]: true }));
                        handleNav({ view: 'client-detail', clientId: client.id });
                      }}
                      className={cn(
                        'flex-1 h-9 pr-2.5 text-left text-[14px] font-medium truncate cursor-pointer',
                        isClientActive
                          ? 'text-[#101828] dark:text-white'
                          : 'text-[#344054] dark:text-[#DCE0E8]'
                      )}
                    >
                      {client.name}
                    </button>
                  </div>

                  {isExpanded && (
                    <div className="mt-1 ml-5 space-y-0.5">
                      {clientSessions.length === 0 ? (
                        <button
                          type="button"
                          onClick={() =>
                            handleNav({ view: 'new-research', preselectedClientId: client.id })
                          }
                          className="w-full text-left px-2.5 py-1.5 text-xs text-[#667085] hover:text-[#101828] dark:text-[#788092] dark:hover:text-white cursor-pointer"
                        >
                          + Draft first research
                        </button>
                      ) : (
                        clientSessions.map((session) => {
                          const isSelected =
                            route.view === 'research' && route.sessionId === session.id;
                          const statusMeta = STATUS_DOT_CLASS[session.status];
                          return (
                            <button
                              key={session.id}
                              type="button"
                              onClick={() =>
                                handleNav({
                                  view: 'research',
                                  sessionId: session.id,
                                  tab: hasBrief(session) ? 'brief' : 'overview',
                                })
                              }
                              className={cn(
                                'w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-[13px] transition-colors text-left cursor-pointer',
                                isSelected
                                  ? 'text-[#1D3587] font-medium bg-[#E4EBF8] dark:bg-transparent dark:text-white'
                                  : 'text-[#475467] hover:bg-[#EFEFF3] hover:text-[#101828] dark:text-[#B4BCCB] dark:hover:bg-[#141720] dark:hover:text-white'
                              )}
                            >
                              <span className="truncate">{session.shortTitle}</span>
                              <span
                                className={cn('h-1.5 w-1.5 rounded-full shrink-0', statusMeta.dot)}
                                title={statusMeta.label}
                                aria-label={statusMeta.label}
                              />
                            </button>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            <button
              type="button"
              onClick={() => {
                onOpenCreateClient();
                onCloseMobile();
              }}
              className="w-full flex items-center gap-2 px-2.5 py-2 mt-1 rounded-md text-[13.5px] text-[#475467] hover:text-[#101828] hover:bg-[#EFEFF3] dark:text-[#B4BCCB] dark:hover:text-white dark:hover:bg-[#141720] transition-colors cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5 shrink-0" />
              <span>Add client</span>
            </button>
          </div>
        </div>
      </nav>

      {/* Clean Footer: Settings + Theme Toggle */}
      <div className="px-3 py-3 border-t border-[#E4E7EC] dark:border-[#1B1E27] flex items-center justify-between gap-1">
        <button
          type="button"
          onClick={() => handleNav({ view: 'settings' })}
          className={cn(
            'flex-1 flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-[13.5px] font-medium transition-colors cursor-pointer',
            route.view === 'settings'
              ? 'bg-[#EAEFF7] text-[#101828] dark:bg-[#181E2E] dark:text-white'
              : 'text-[#475467] hover:bg-[#EFEFF3] hover:text-[#101828] dark:text-[#DCE0E8] dark:hover:bg-[#141720] dark:hover:text-white'
          )}
        >
          <Settings className="h-4 w-4 shrink-0 text-[#8B6EE8] dark:text-[#9D82F0]" />
          <span>Settings</span>
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={`Switch to ${settings.theme === 'dark' ? 'light' : 'dark'} mode`}
          title={`Switch to ${settings.theme === 'dark' ? 'light' : 'dark'} mode`}
          className="h-8 w-8 inline-flex items-center justify-center rounded-md text-[#475467] hover:bg-[#EFEFF3] hover:text-[#101828] dark:text-[#8E96A8] dark:hover:bg-[#141720] dark:hover:text-white transition-colors shrink-0 cursor-pointer"
        >
          {settings.theme === 'dark' ? (
            <Sun className="h-3.5 w-3.5" />
          ) : (
            <Moon className="h-3.5 w-3.5" />
          )}
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside
        className={cn(
          'hidden lg:block shrink-0 transition-[width] duration-200 overflow-hidden',
          collapsed ? 'w-0' : 'w-[240px]'
        )}
      >
        <div className="w-[240px] h-full">{sidebarContent}</div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-50 w-[260px] max-w-[85vw] h-full">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
