import React, { useState } from 'react';
import { Check, Plus, Trash2 } from 'lucide-react';
import type {
  ClientAccount,
  CurrencyCode,
  WorkMode,
  WorkspaceSettings,
} from '../../types/research';
import { Button, FieldLabel, Input, Select, Switch } from '../ui/primitives';

interface SettingsViewProps {
  settings: WorkspaceSettings;
  clients: ClientAccount[];
  onUpdateSettings: (next: WorkspaceSettings) => void;
}

export function SettingsView({ settings, clients, onUpdateSettings }: SettingsViewProps) {
  const [newScope, setNewScope] = useState<string>('Global');
  const [newInstruction, setNewInstruction] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  const flashSaved = () => {
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2400);
  };

  const handleFieldChange = <K extends keyof WorkspaceSettings>(
    key: K,
    value: WorkspaceSettings[K]
  ) => {
    onUpdateSettings({ ...settings, [key]: value });
    flashSaved();
  };

  const handleAddMemory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newInstruction.trim()) return;
    const nextMemories = [
      {
        id: `mem-${Date.now()}`,
        scope: newScope,
        instruction: newInstruction.trim(),
        enabled: true,
        updatedAt: new Date().toISOString(),
      },
      ...settings.memories,
    ];
    onUpdateSettings({ ...settings, memories: nextMemories });
    setNewInstruction('');
    flashSaved();
  };

  const toggleMemory = (id: string) => {
    onUpdateSettings({
      ...settings,
      memories: settings.memories.map((m) =>
        m.id === id ? { ...m, enabled: !m.enabled } : m
      ),
    });
  };

  const deleteMemory = (id: string) => {
    onUpdateSettings({
      ...settings,
      memories: settings.memories.filter((m) => m.id !== id),
    });
  };

  return (
    <div className="max-w-[820px] mx-auto px-5 sm:px-8 py-6 sm:py-8 space-y-7">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#101828] dark:text-[#F5F7FA]">
            Settings
          </h1>
          <p className="mt-1 text-sm text-[#475467] dark:text-[#8E96A8]">
            Manage CSM profile, theme, default market currency, human-in-the-loop checkpoints, and persistent agent memory.
          </p>
        </div>

        {savedNotice && (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
            <Check className="h-3.5 w-3.5" />
            <span>Saved</span>
          </span>
        )}
      </div>

      {/* Profile & Appearance */}
      <section className="rounded-xl border border-[#E4E7EC] dark:border-[#1F2430] bg-white dark:bg-[#0E1016] p-5 space-y-4">
        <h2 className="text-sm font-semibold text-[#101828] dark:text-[#ECEEF2]">
          Profile &amp; appearance
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <FieldLabel htmlFor="set-name">Full name</FieldLabel>
            <Input
              id="set-name"
              value={settings.userName}
              onChange={(e) => handleFieldChange('userName', e.target.value)}
            />
          </div>
          <div>
            <FieldLabel htmlFor="set-role">Role title</FieldLabel>
            <Input
              id="set-role"
              value={settings.userRole}
              onChange={(e) => handleFieldChange('userRole', e.target.value)}
            />
          </div>
          <div>
            <FieldLabel htmlFor="set-email">Work email</FieldLabel>
            <Input
              id="set-email"
              type="email"
              value={settings.userEmail}
              onChange={(e) => handleFieldChange('userEmail', e.target.value)}
            />
          </div>
        </div>

        <div className="pt-3 border-t border-[#F0F2F5] dark:border-[#1A1E29] flex items-center justify-between gap-4">
          <div>
            <p className="text-[13px] font-medium text-[#101828] dark:text-[#ECEEF2]">
              Interface theme
            </p>
            <p className="text-xs text-[#667085] dark:text-[#858D9F]">
              Switch between light and dark workspace surfaces.
            </p>
          </div>
          <div className="inline-flex p-1 rounded-lg bg-[#F1F3F6] dark:bg-[#151923] border border-[#E4E7EC] dark:border-[#1F2430]">
            {(['dark', 'light'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => handleFieldChange('theme', mode)}
                className={`px-3 py-1 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer ${
                  settings.theme === mode
                    ? 'bg-white dark:bg-[#232A3B] text-[#101828] dark:text-[#F5F7FA] shadow-xs'
                    : 'text-[#667085] dark:text-[#8E96A8]'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Research Defaults */}
      <section className="rounded-xl border border-[#E4E7EC] dark:border-[#1F2430] bg-white dark:bg-[#0E1016] p-5 space-y-4">
        <h2 className="text-sm font-semibold text-[#101828] dark:text-[#ECEEF2]">
          Research &amp; currency defaults
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <FieldLabel htmlFor="set-currency">Default currency</FieldLabel>
            <Select
              id="set-currency"
              value={settings.defaultCurrency}
              onChange={(e) =>
                handleFieldChange('defaultCurrency', e.target.value as CurrencyCode)
              }
            >
              <option value="INR">INR (₹ LPA)</option>
              <option value="USD">USD ($k)</option>
              <option value="EUR">EUR (€k)</option>
              <option value="GBP">GBP (£k)</option>
              <option value="SGD">SGD (S$k)</option>
            </Select>
          </div>
          <div>
            <FieldLabel htmlFor="set-wm">Default work mode</FieldLabel>
            <Select
              id="set-wm"
              value={settings.defaultWorkMode}
              onChange={(e) =>
                handleFieldChange('defaultWorkMode', e.target.value as WorkMode)
              }
            >
              <option value="Onsite">Onsite</option>
              <option value="Hybrid">Hybrid</option>
              <option value="Remote">Remote</option>
            </Select>
          </div>
        </div>

        <div className="pt-3 border-t border-[#F0F2F5] dark:border-[#1A1E29] space-y-3.5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-[13px] font-medium text-[#101828] dark:text-[#ECEEF2]">
                Require search plan approval before execution
              </p>
              <p className="text-xs text-[#667085] dark:text-[#858D9F]">
                Pause agent workflow for CSM review of JSearch &amp; SerpApi queries.
              </p>
            </div>
            <Switch
              checked={settings.requirePlanApproval}
              onCheckedChange={(v) => handleFieldChange('requirePlanApproval', v)}
              aria-label="Require search plan approval"
            />
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-[13px] font-medium text-[#101828] dark:text-[#ECEEF2]">
                Auto-deduplicate cross-board postings
              </p>
              <p className="text-xs text-[#667085] dark:text-[#858D9F]">
                Merge overlapping Adzuna, JSearch and Google Jobs listings before computing medians.
              </p>
            </div>
            <Switch
              checked={settings.autoDeduplicate}
              onCheckedChange={(v) => handleFieldChange('autoDeduplicate', v)}
              aria-label="Auto-deduplicate cross-board postings"
            />
          </div>
        </div>
      </section>

      {/* Workspace Memory */}
      <section className="rounded-xl border border-[#E4E7EC] dark:border-[#1F2430] bg-white dark:bg-[#0E1016] p-5 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-[#101828] dark:text-[#ECEEF2]">
            Agent research memory
          </h2>
          <p className="text-xs text-[#667085] dark:text-[#858D9F] mt-0.5">
            Persistent instructions automatically injected into search planning and market brief synthesis.
          </p>
        </div>

        <form onSubmit={handleAddMemory} className="flex flex-col sm:flex-row gap-2.5">
          <Select
            aria-label="Memory scope"
            value={newScope}
            onChange={(e) => setNewScope(e.target.value)}
            className="sm:w-36 shrink-0"
          >
            <option value="Global">Global</option>
            {clients.map((c) => (
              <option key={c.id} value={c.name}>
                {c.name}
              </option>
            ))}
          </Select>
          <Input
            aria-label="New research memory instruction"
            value={newInstruction}
            onChange={(e) => setNewInstruction(e.target.value)}
            placeholder="e.g. Always highlight notice-period friction for senior India roles..."
          />
          <Button type="submit" variant="primary" disabled={!newInstruction.trim()}>
            <Plus className="h-3.5 w-3.5" />
            <span>Add rule</span>
          </Button>
        </form>

        <div className="divide-y divide-[#F0F2F5] dark:divide-[#1A1E29]">
          {settings.memories.map((item) => (
            <div key={item.id} className="py-3 flex items-start justify-between gap-4">
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="text-[11.5px] font-medium text-[#4668D6] dark:text-[#7B9CF2]">
                  {item.scope}
                </p>
                <p
                  className={`text-[13px] leading-relaxed ${
                    item.enabled
                      ? 'text-[#101828] dark:text-[#ECEEF2]'
                      : 'text-[#98A2B3] dark:text-[#5F6778] line-through'
                  }`}
                >
                  {item.instruction}
                </p>
              </div>
              <div className="flex items-center gap-2.5 shrink-0 pt-1">
                <Switch
                  checked={item.enabled}
                  onCheckedChange={() => toggleMemory(item.id)}
                  aria-label={`Toggle memory rule for ${item.scope}`}
                />
                <button
                  type="button"
                  onClick={() => deleteMemory(item.id)}
                  aria-label={`Delete memory rule for ${item.scope}`}
                  className="h-7 w-7 inline-flex items-center justify-center rounded-md text-[#98A2B3] hover:text-red-600 dark:hover:text-red-400 hover:bg-[#F1F3F6] dark:hover:bg-[#171B24] cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
