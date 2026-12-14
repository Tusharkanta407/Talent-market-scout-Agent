import React, { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowRight, Check, Pencil, Plus, X } from 'lucide-react';
import type {
  AppRoute,
  ClientAccount,
  CurrencyCode,
  ResearchSession,
  WorkMode,
} from '../../types/research';
import { hasBrief } from '../../types/research';
import { formatRelativeDate, parseCommaList } from '../../lib/researchLogic';
import {
  Button,
  FieldError,
  FieldLabel,
  Input,
  Select,
  StatusText,
  Textarea,
} from '../ui/primitives';

const clientSchema = z.object({
  name: z.string().trim().min(2, 'Company name is required (at least 2 characters).'),
  industry: z.string().trim().min(2, 'Industry is required.'),
  description: z.string().trim().min(10, 'Provide a short client overview (at least 10 characters).'),
  preferredLocationsText: z.string().trim().min(2, 'Enter at least one hiring location.'),
  preferredCurrency: z.enum(['INR', 'USD', 'EUR', 'GBP', 'SGD']),
  defaultWorkMode: z.enum(['Onsite', 'Hybrid', 'Remote']),
  knownCompetitorsText: z.string().trim().min(2, 'List at least one known competitor.'),
  researchPreferences: z.string().trim().optional(),
});

type ClientFormValues = z.infer<typeof clientSchema>;

interface ClientModalProps {
  open: boolean;
  onClose: () => void;
  onCreateClient: (client: Omit<ClientAccount, 'id' | 'createdAt' | 'updatedAt'>) => void;
}

export function CreateClientModal({ open, onClose, onCreateClient }: ClientModalProps) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ClientFormValues>({
    resolver: zodResolver(clientSchema),
    defaultValues: {
      name: '',
      industry: '',
      description: '',
      preferredLocationsText: '',
      preferredCurrency: 'INR',
      defaultWorkMode: 'Hybrid',
      knownCompetitorsText: '',
      researchPreferences: '',
    },
  });

  useEffect(() => {
    if (!open) reset();
  }, [open, reset]);

  if (!open) return null;

  const onSubmit = (values: ClientFormValues) => {
    onCreateClient({
      name: values.name,
      industry: values.industry,
      description: values.description,
      preferredLocations: parseCommaList(values.preferredLocationsText),
      preferredCurrency: values.preferredCurrency as CurrencyCode,
      defaultWorkMode: values.defaultWorkMode as WorkMode,
      knownCompetitors: parseCommaList(values.knownCompetitorsText),
      researchPreferences: values.researchPreferences?.trim() || '',
    });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-client-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div className="fixed inset-0 bg-black/60" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-xl border border-[#E4E7EC] dark:border-[#242938] bg-white dark:bg-[#10131A] p-6">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#E4E7EC] dark:border-[#1F2430]">
          <div>
            <h2
              id="create-client-title"
              className="text-base font-semibold text-[#101828] dark:text-[#F5F7FA]"
            >
              Create client account
            </h2>
            <p className="text-xs text-[#667085] dark:text-[#858D9F] mt-0.5">
              Defaults automatically pre-fill new hiring market research runs for this client.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="h-7 w-7 inline-flex items-center justify-center rounded-md text-[#667085] hover:text-[#101828] dark:text-[#858D9F] dark:hover:text-[#F1F3F7] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <FieldLabel htmlFor="client-name" required>
                Company name
              </FieldLabel>
              <Input id="client-name" placeholder="e.g. Swiggy" {...register('name')} />
              <FieldError message={errors.name?.message} />
            </div>
            <div>
              <FieldLabel htmlFor="client-industry" required>
                Industry
              </FieldLabel>
              <Input
                id="client-industry"
                placeholder="e.g. Consumer Delivery & Logistics"
                {...register('industry')}
              />
              <FieldError message={errors.industry?.message} />
            </div>
          </div>

          <div>
            <FieldLabel htmlFor="client-desc" required>
              Description
            </FieldLabel>
            <Textarea
              id="client-desc"
              rows={2}
              placeholder="Brief overview of hiring hubs, engineering org structure, and talent positioning."
              {...register('description')}
            />
            <FieldError message={errors.description?.message} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="sm:col-span-1">
              <FieldLabel htmlFor="client-currency" required>
                Preferred currency
              </FieldLabel>
              <Select id="client-currency" {...register('preferredCurrency')}>
                <option value="INR">INR (₹ LPA)</option>
                <option value="USD">USD ($k)</option>
                <option value="EUR">EUR (€k)</option>
                <option value="GBP">GBP (£k)</option>
                <option value="SGD">SGD (S$k)</option>
              </Select>
            </div>
            <div className="sm:col-span-1">
              <FieldLabel htmlFor="client-workmode" required>
                Default work mode
              </FieldLabel>
              <Select id="client-workmode" {...register('defaultWorkMode')}>
                <option value="Onsite">Onsite</option>
                <option value="Hybrid">Hybrid</option>
                <option value="Remote">Remote</option>
              </Select>
            </div>
            <div className="sm:col-span-1">
              <FieldLabel htmlFor="client-locations" required>
                Preferred locations
              </FieldLabel>
              <Input
                id="client-locations"
                placeholder="Bangalore, Hyderabad"
                {...register('preferredLocationsText')}
              />
              <FieldError message={errors.preferredLocationsText?.message} />
            </div>
          </div>

          <div>
            <FieldLabel htmlFor="client-competitors" required>
              Known competitors (comma-separated)
            </FieldLabel>
            <Input
              id="client-competitors"
              placeholder="Zomato, Blinkit, Zepto, Uber Eats"
              {...register('knownCompetitorsText')}
            />
            <FieldError message={errors.knownCompetitorsText?.message} />
          </div>

          <div>
            <FieldLabel htmlFor="client-prefs">Additional research preferences</FieldLabel>
            <Textarea
              id="client-prefs"
              rows={2}
              placeholder="Compensation normalization rules, peer exclusions, or leveling notes."
              {...register('researchPreferences')}
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#E4E7EC] dark:border-[#1F2430]">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Create client account
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface ClientsDirectoryViewProps {
  clients: ClientAccount[];
  sessions: ResearchSession[];
  onNavigate: (route: AppRoute) => void;
  onOpenCreateClient: () => void;
}

export function ClientsDirectoryView({
  clients,
  sessions,
  onNavigate,
  onOpenCreateClient,
}: ClientsDirectoryViewProps) {
  return (
    <div className="max-w-[1040px] mx-auto px-5 sm:px-8 py-6 sm:py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#101828] dark:text-[#F5F7FA]">
            Client accounts
          </h1>
          <p className="mt-1 text-sm text-[#475467] dark:text-[#8E96A8]">
            Configure preferred hiring locations, currencies, competitors, and research defaults per enterprise account.
          </p>
        </div>

        <Button variant="primary" onClick={onOpenCreateClient}>
          <Plus className="h-4 w-4" />
          <span>Add client</span>
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {clients.map((client) => {
          const clientSessions = sessions.filter((s) => s.clientId === client.id);
          return (
            <div
              key={client.id}
              className="rounded-xl border border-[#E4E7EC] dark:border-[#1F2430] bg-white dark:bg-[#0E1016] p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-[#101828] dark:text-[#F5F7FA]">
                      {client.name}
                    </h2>
                    <p className="text-xs text-[#667085] dark:text-[#8E96A8] mt-0.5">
                      {client.industry} · {client.preferredCurrency} · {client.defaultWorkMode}
                    </p>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-[#667085] dark:text-[#858D9F]">
                    {clientSessions.length} runs
                  </span>
                </div>

                <p className="text-[13px] text-[#475467] dark:text-[#A1A9B8] leading-relaxed">
                  {client.description}
                </p>

                <div className="pt-1 space-y-1 text-xs text-[#667085] dark:text-[#858D9F]">
                  <p>
                    <span className="font-medium text-[#344054] dark:text-[#C4CBD8]">Locations: </span>
                    {client.preferredLocations.join(', ')}
                  </p>
                  <p>
                    <span className="font-medium text-[#344054] dark:text-[#C4CBD8]">Competitors: </span>
                    {client.knownCompetitors.join(', ')}
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-[#F0F2F5] dark:border-[#1A1E29] flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate({ view: 'client-detail', clientId: client.id })}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#4668D6] dark:text-[#7898F0] hover:underline cursor-pointer"
                >
                  <span>Manage client &amp; history</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    onNavigate({ view: 'new-research', preselectedClientId: client.id })
                  }
                >
                  New research
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface ClientDetailViewProps {
  client: ClientAccount;
  sessions: ResearchSession[];
  onNavigate: (route: AppRoute) => void;
  onUpdateClient: (client: ClientAccount) => void;
}

export function ClientDetailView({
  client,
  sessions,
  onNavigate,
  onUpdateClient,
}: ClientDetailViewProps) {
  const [editing, setEditing] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ClientFormValues>({
    resolver: zodResolver(clientSchema),
    defaultValues: {
      name: client.name,
      industry: client.industry,
      description: client.description,
      preferredLocationsText: client.preferredLocations.join(', '),
      preferredCurrency: client.preferredCurrency,
      defaultWorkMode: client.defaultWorkMode,
      knownCompetitorsText: client.knownCompetitors.join(', '),
      researchPreferences: client.researchPreferences,
    },
  });

  useEffect(() => {
    reset({
      name: client.name,
      industry: client.industry,
      description: client.description,
      preferredLocationsText: client.preferredLocations.join(', '),
      preferredCurrency: client.preferredCurrency,
      defaultWorkMode: client.defaultWorkMode,
      knownCompetitorsText: client.knownCompetitors.join(', '),
      researchPreferences: client.researchPreferences,
    });
    setEditing(false);
  }, [client, reset]);

  const onSubmit = (values: ClientFormValues) => {
    onUpdateClient({
      ...client,
      name: values.name,
      industry: values.industry,
      description: values.description,
      preferredLocations: parseCommaList(values.preferredLocationsText),
      preferredCurrency: values.preferredCurrency as CurrencyCode,
      defaultWorkMode: values.defaultWorkMode as WorkMode,
      knownCompetitors: parseCommaList(values.knownCompetitorsText),
      researchPreferences: values.researchPreferences?.trim() || '',
      updatedAt: new Date().toISOString(),
    });
    setEditing(false);
    setSavedBanner(true);
    setTimeout(() => setSavedBanner(false), 3000);
  };

  return (
    <div className="max-w-[1040px] mx-auto px-5 sm:px-8 py-6 sm:py-8 space-y-7">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#101828] dark:text-[#F5F7FA]">
            {client.name}
          </h1>
          <p className="mt-1 text-sm text-[#475467] dark:text-[#8E96A8]">
            {client.industry} · {client.preferredCurrency} · Default {client.defaultWorkMode}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {!editing && (
            <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
              <Pencil className="h-3.5 w-3.5" />
              <span>Edit preferences</span>
            </Button>
          )}
          <Button
            variant="primary"
            size="sm"
            onClick={() => onNavigate({ view: 'new-research', preselectedClientId: client.id })}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New research for {client.name}</span>
          </Button>
        </div>
      </div>

      {savedBanner && (
        <div className="rounded-lg border border-emerald-300 dark:border-emerald-500/35 bg-emerald-50 dark:bg-emerald-950/25 px-4 py-2.5 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
          <Check className="h-3.5 w-3.5" />
          <span>Client account preferences updated.</span>
        </div>
      )}

      {/* Client Overview / Edit Form */}
      <section className="rounded-xl border border-[#E4E7EC] dark:border-[#1F2430] bg-white dark:bg-[#0E1016] p-5">
        {editing ? (
          <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <FieldLabel htmlFor="edit-name" required>
                  Company name
                </FieldLabel>
                <Input id="edit-name" {...register('name')} />
                <FieldError message={errors.name?.message} />
              </div>
              <div>
                <FieldLabel htmlFor="edit-industry" required>
                  Industry
                </FieldLabel>
                <Input id="edit-industry" {...register('industry')} />
                <FieldError message={errors.industry?.message} />
              </div>
            </div>

            <div>
              <FieldLabel htmlFor="edit-desc" required>
                Description
              </FieldLabel>
              <Textarea id="edit-desc" rows={2} {...register('description')} />
              <FieldError message={errors.description?.message} />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <FieldLabel htmlFor="edit-loc" required>
                  Preferred locations
                </FieldLabel>
                <Input id="edit-loc" {...register('preferredLocationsText')} />
                <FieldError message={errors.preferredLocationsText?.message} />
              </div>
              <div>
                <FieldLabel htmlFor="edit-cur" required>
                  Preferred currency
                </FieldLabel>
                <Select id="edit-cur" {...register('preferredCurrency')}>
                  <option value="INR">INR (₹ LPA)</option>
                  <option value="USD">USD ($k)</option>
                  <option value="EUR">EUR (€k)</option>
                  <option value="GBP">GBP (£k)</option>
                  <option value="SGD">SGD (S$k)</option>
                </Select>
              </div>
              <div>
                <FieldLabel htmlFor="edit-wm" required>
                  Default work mode
                </FieldLabel>
                <Select id="edit-wm" {...register('defaultWorkMode')}>
                  <option value="Onsite">Onsite</option>
                  <option value="Hybrid">Hybrid</option>
                  <option value="Remote">Remote</option>
                </Select>
              </div>
            </div>

            <div>
              <FieldLabel htmlFor="edit-comp" required>
                Known competitors
              </FieldLabel>
              <Input id="edit-comp" {...register('knownCompetitorsText')} />
              <FieldError message={errors.knownCompetitorsText?.message} />
            </div>

            <div>
              <FieldLabel htmlFor="edit-prefs">Additional research preferences</FieldLabel>
              <Textarea id="edit-prefs" rows={2} {...register('researchPreferences')} />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button variant="outline" size="sm" onClick={() => setEditing(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm">
                Save preferences
              </Button>
            </div>
          </form>
        ) : (
          <div className="space-y-5">
            <p className="text-sm text-[#344054] dark:text-[#C4CBD8] leading-relaxed">
              {client.description}
            </p>

            <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-[#F0F2F5] dark:border-[#1A1E29]">
              <div>
                <dt className="text-[11.5px] text-[#667085] dark:text-[#788092]">
                  Preferred locations
                </dt>
                <dd className="mt-1 text-[13px] font-medium text-[#101828] dark:text-[#ECEEF2]">
                  {client.preferredLocations.join(', ')}
                </dd>
              </div>
              <div>
                <dt className="text-[11.5px] text-[#667085] dark:text-[#788092]">
                  Preferred currency
                </dt>
                <dd className="mt-1 text-[13px] font-medium font-mono text-[#101828] dark:text-[#ECEEF2]">
                  {client.preferredCurrency}
                </dd>
              </div>
              <div>
                <dt className="text-[11.5px] text-[#667085] dark:text-[#788092]">
                  Default work mode
                </dt>
                <dd className="mt-1 text-[13px] font-medium text-[#101828] dark:text-[#ECEEF2]">
                  {client.defaultWorkMode}
                </dd>
              </div>
              <div>
                <dt className="text-[11.5px] text-[#667085] dark:text-[#788092]">
                  Known competitors
                </dt>
                <dd className="mt-1 text-[13px] font-medium text-[#101828] dark:text-[#ECEEF2]">
                  {client.knownCompetitors.join(', ')}
                </dd>
              </div>
            </dl>

            {client.researchPreferences && (
              <div className="pt-4 border-t border-[#F0F2F5] dark:border-[#1A1E29]">
                <p className="text-[11.5px] text-[#667085] dark:text-[#788092]">
                  Additional research preferences
                </p>
                <p className="mt-1 text-[13px] text-[#344054] dark:text-[#C4CBD8] leading-relaxed">
                  {client.researchPreferences}
                </p>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Client Research History */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-[#101828] dark:text-[#ECEEF2]">
          Research history ({sessions.length})
        </h2>

        <div className="rounded-xl border border-[#E4E7EC] dark:border-[#1F2430] bg-white dark:bg-[#0E1016] overflow-x-auto">
          {sessions.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm font-medium text-[#101828] dark:text-[#ECEEF2]">
                No research sessions for {client.name} yet
              </p>
              <Button
                variant="primary"
                size="sm"
                onClick={() => onNavigate({ view: 'new-research', preselectedClientId: client.id })}
              >
                Start first research
              </Button>
            </div>
          ) : (
            <table className="w-full text-left border-collapse min-w-[600px]">
              <thead>
                <tr className="border-b border-[#E4E7EC] dark:border-[#1F2430] text-[11.5px] font-medium text-[#667085] dark:text-[#788092]">
                  <th className="py-2.5 px-4">Role</th>
                  <th className="py-2.5 px-4">Location</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">Updated</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F2F5] dark:divide-[#191D27] text-[13px]">
                {sessions.map((session) => (
                  <tr
                    key={session.id}
                    className="hover:bg-[#F8FAFC] dark:hover:bg-[#131722] transition-colors"
                  >
                    <td className="py-3 px-4 font-medium text-[#101828] dark:text-[#F5F7FA]">
                      {session.roleTitle}
                    </td>
                    <td className="py-3 px-4 text-[#475467] dark:text-[#A1A9B8]">
                      {session.location}
                    </td>
                    <td className="py-3 px-4">
                      <StatusText status={session.status} />
                    </td>
                    <td className="py-3 px-4 font-mono text-xs tabular-nums text-[#667085] dark:text-[#858D9F]">
                      {formatRelativeDate(session.updatedAt)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate({
                            view: 'research',
                            sessionId: session.id,
                            tab: hasBrief(session) ? 'brief' : 'overview',
                          })
                        }
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#4668D6] dark:text-[#7898F0] hover:underline cursor-pointer"
                      >
                        <span>Open research</span>
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
