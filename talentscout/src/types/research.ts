// Shapes mirror the FastAPI DTOs in backend/app/api/frontend_adapter.py.

export type CurrencyCode = 'INR' | 'USD' | 'EUR' | 'GBP' | 'SGD';

export type WorkMode = 'Onsite' | 'Hybrid' | 'Remote';
export type PostingWorkMode = WorkMode | 'Unspecified';

export type ResearchStatus = 'completed' | 'running' | 'awaiting_input' | 'failed' | 'cancelled';

export type MarketOutlook = 'Favourable' | 'Competitive' | 'Hard to fill';

export type Confidence = 'High' | 'Medium' | 'Low';

export type SourceName = 'Adzuna' | 'JSearch' | 'SerpApi';

export interface ClientAccount {
  id: string;
  name: string;
  industry: string;
  description: string;
  preferredLocations: string[];
  preferredCurrency: CurrencyCode;
  defaultWorkMode: WorkMode;
  knownCompetitors: string[];
  researchPreferences: string;
  createdAt: string;
  updatedAt: string;
}

export type TimelineStepStatus = 'completed' | 'running' | 'awaiting_input' | 'pending' | 'failed';

export interface AgentTimelineStep {
  id: string;
  label: string;
  detail?: string | null;
  node?: string;
  tool?: 'LangGraph' | 'JobSearch' | 'Deduplicator' | 'MarketAnalyzer' | 'BriefWriter';
  status: TimelineStepStatus;
  timestamp?: string;
  data?: Record<string, unknown>;
}

export interface ClarificationQuestion {
  id: string;
  question: string;
  rationale: string;
  options: string[];
  field?: string;
  selectedAnswer?: string;
}

export interface SearchPlan {
  approved: boolean;
  titleVariants: string[];
  targetLocations: string[];
  location: string;
  countryCode: string;
  maxDaysOld: number;
  targetPostings: number;
  minPostings: number;
  estimatedPostings: number;
  competitorFocus: string[];
  excludeKeywords: string[];
  sources: string[];
  adzunaQueries: string[];
  jsearchQueries: string[];
  serpapiQueries: string[];
  experienceFilter: string;
  deduplicationStrategy: string;
  rationale: string;
  broadenLevel: number;
}

/** Fields the CSM may change at the plan-approval pause (sent as snake_case to the backend). */
export interface PlanEdits {
  title_variants?: string[];
  location?: string;
  max_days_old?: number;
  competitors?: string[];
  exclude_keywords?: string[];
}

export interface SkillFrequency {
  skill: string;
  percentage: number;
  postingCount: number;
  category: string;
  postingIds?: string[];
}

export interface SalaryBandBucket {
  band: string;
  count: number;
  minVal: number;
  maxVal: number;
}

export interface CompetitorDemand {
  company: string;
  activePostings: number;
  medianPayNumeric: number;
  medianPayFormatted: string;
  workMode: PostingWorkMode;
  isRequestedCompetitor?: boolean;
  found?: boolean;
  postingIds?: string[];
  topSkills?: string[];
}

export interface JobPostingEvidence {
  id: string;
  title: string;
  company: string;
  location: string;
  workMode: PostingWorkMode;
  source: SourceName | string;
  sources: string[];
  publisher?: string | null;
  postedDaysAgo: number | null;
  postedAt?: string | null;
  salaryMin?: number | null;
  salaryMax?: number | null;
  salaryDisplay: string;
  salaryOrigin?: string | null;
  currency: CurrencyCode;
  experienceYears: string;
  skills: string[];
  summary: string;
  sourceUrl: string;
  dedupeClusterSize: number;
  relevant?: boolean | null;
}

export interface BriefInsight {
  factId: string;
  dimension: string;
  text: string;
  confidence: Confidence;
  postingCount: number;
  baseCount: number;
  postingIds: string[];
  confidenceReason: string;
}

export interface RunNotes {
  postingsFetched: number;
  duplicatesRemoved: number;
  postingsAnalysed: number;
  postingsExcluded: number;
  batches: number;
  sourcesUsed: Record<string, number>;
  sourceErrors: string[];
  fetchAttempts: number;
  broadenSteps: string[];
  questionsAsked: { question: string; answer: string }[];
  assumptions: string[];
  planEdits: string[];
  warnings: string[];
  modelsUsed: string[];
  extractionMethods: Record<string, number>;
  [key: string]: unknown;
}

export interface MarketBrief {
  totalPostings: number;
  uniqueEmployers: number;
  medianPayNumeric: number;
  medianPayFormatted: string;
  p25PayFormatted: string;
  p75PayFormatted: string;
  salaryDisclosed: number;
  salaryDisclosureRate: number;
  currency: CurrencyCode;
  outlook: MarketOutlook;
  outlookSummary: string;
  outlookSignal?: { label?: string; points?: number; reasons?: string[] };
  executiveSummary: string;
  topSkills: SkillFrequency[];
  salaryDistribution: SalaryBandBucket[];
  competitorDemand: CompetitorDemand[];
  recommendations: {
    suggestedTitle: string;
    titleRationale: string;
    suggestedSalaryRange: string;
    salaryBandConfidence: Confidence;
    leadSkills: string;
    sourcingChannel: string;
    notes: string[];
  };
  insights: BriefInsight[];
  recency: Record<string, number>;
  sourceMix: Record<string, number>;
  publisherMix: Record<string, number>;
  runNotes: RunNotes;
  corrections: string[];
  approved: boolean;
  approvedAt?: string | null;
  generatedAt?: string;
}

export interface AgentMessage {
  id: string;
  role: 'assistant' | 'user';
  content: string;
  timestamp: string;
  refinementApplied?: string | null;
}

export interface ResearchRequirements {
  roleTitle: string;
  experienceBand: string;
  location: string;
  workMode: WorkMode;
  currency: CurrencyCode;
  targetBudgetMin?: number;
  targetBudgetMax?: number;
  prioritySkills: string[];
  competitors: string[];
  urgency: 'Standard (30-45d)' | 'High (15-30d)' | 'Critical (<15d)';
  csmNotes: string;
}

export type InterruptType = 'clarification' | 'plan_approval' | 'brief_review';

export interface PendingInterrupt {
  type: InterruptType;
  round?: number;
  reasoning?: string;
  questions?: { id: string; question: string; options?: string[]; field?: string; rationale?: string }[];
  plan?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface ResearchSession {
  id: string;
  threadId: string;
  runId?: string;
  clientId: string;
  clientName?: string | null;
  shortTitle: string;
  roleTitle: string;
  location: string;
  status: ResearchStatus;
  errorMessage?: string | null;
  createdAt: string;
  updatedAt: string;
  requirements: Partial<ResearchRequirements>;
  pendingInterrupt: PendingInterrupt | null;
  timeline: AgentTimelineStep[];
  clarifications: ClarificationQuestion[];
  answeredClarifications: ClarificationQuestion[];
  assumptions: string[];
  searchPlan: SearchPlan | null;
  brief: MarketBrief | null;
  briefMarkdown?: string | null;
  evidence: JobPostingEvidence[];
  messages: AgentMessage[];
  fetchErrors: string[];
  broadenHistory: string[];
  /** False for lightweight list entries until the full session is fetched. */
  loaded: boolean;
  /** Present on list entries so lists can show brief status without the full brief. */
  briefSummary?: {
    outlook?: MarketOutlook | null;
    totalPostings?: number | null;
    medianPayFormatted?: string | null;
    approved: boolean;
  } | null;
}

export interface MemoryItem {
  id: string;
  scope: 'Global' | string;
  instruction: string;
  enabled: boolean;
  updatedAt: string;
}

export interface WorkspaceSettings {
  userName: string;
  userRole: string;
  userEmail: string;
  defaultCurrency: CurrencyCode;
  defaultWorkMode: WorkMode;
  requirePlanApproval: boolean;
  autoDeduplicate: boolean;
  theme: 'dark' | 'light';
  memories: MemoryItem[];
}

export type AppRoute =
  | { view: 'overview' }
  | { view: 'all-research' }
  | { view: 'clients' }
  | { view: 'client-detail'; clientId: string }
  | { view: 'new-research'; preselectedClientId?: string }
  | { view: 'research'; sessionId: string; tab?: 'overview' | 'brief' | 'evidence' | 'search-plan' }
  | { view: 'settings' };

export function hasBrief(s: ResearchSession): boolean {
  return Boolean(s.brief || s.briefSummary?.outlook);
}

export function briefApproved(s: ResearchSession): boolean {
  return Boolean(s.brief?.approved ?? s.briefSummary?.approved);
}
