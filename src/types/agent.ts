export type AgentStatus = 'active' | 'idle' | 'running' | 'success' | 'error';

export type AgentIconKey =
  | 'tiktok'
  | 'reddit'
  | 'instagram'
  | 'youtube'
  | 'flower'
  | 'mail'
  | 'figma'
  | 'mic'
  | 'chart'
  | 'stripe'
  | 'calendar'
  | 'x'
  | 'newsletter'
  | 'hubspot'
  | 'zoom'
  | 'doc'
  | 'dollar'
  | 'message'
  | 'google'
  | 'spark'
  | 'database'
  | 'activity'
  | 'terminal'
  | 'cpu'
  | 'lock'
  | 'shield'
  | 'workflow'
  | 'bot'
  | 'network'
  | 'server';

export type Agent = {
  id: string;
  name: string;
  icon: AgentIconKey;
  highlighted?: boolean;
  description: string;
  status: AgentStatus;
  platform?: string;
};

export type GroupPosition =
  | 'top-left'
  | 'top-right'
  | 'middle-left'
  | 'middle-right'
  | 'bottom-left'
  | 'bottom-right';

export type Group = {
  id: string;
  title: string;
  position: GroupPosition;
  agents: Agent[];
};

export type StatusFilter = 'all' | 'active' | 'idle' | 'running' | 'success' | 'error' | 'highlighted';

export type ReflectionStep = {
  phase: 'observation' | 'correlation' | 'risk' | 'recommendation';
  title: string;
  detail: string;
};

export type ServiceReflection = {
  serviceId?: string;
  serviceName?: string;
  scopeType?: 'service' | 'rubrique' | 'cluster' | 'global';
  criticalityScore?: number;
  impactedWorkflows?: string[];
  summary: string;
  rootCause?: string;
  confidenceScore: number;
  engine: 'gemini' | 'deterministic-sre';
  generatedAt: string;
  steps: ReflectionStep[];
};

export type OperationalActionPriority = 'P1' | 'P2' | 'P3';

export type OperationalActionType =
  | 'activate_standby'
  | 'recover_agent'
  | 'enforce_zero_trust'
  | 'configure_ai_secret'
  | 'latency_probe';

export type OperationalCheckSummary = {
  serverProbes: { healthy: number; total: number; ok: boolean };
  linkedAgents: { healthy: number; total: number; erroredAgentIds: string[]; ok: boolean };
  aiCopilotReady: { configured: boolean; ok: boolean };
  zeroTrustReady: { enforced: boolean; wafMode: 'blocking' | 'monitoring'; ok: boolean };
};

export type OperationalActionStep = {
  id: string;
  priority: OperationalActionPriority;
  type: OperationalActionType;
  serviceId?: string;
  serviceName?: string;
  rubriqueId?: string;
  rubriqueTitle?: string;
  linkedAgentId?: string;
  status: 'pending' | 'completed' | 'blocked';
  autoExecutable: boolean;
  title: string;
  diagnosis: string;
  requiredCheck: string;
};

export type OperationalActionPlan = {
  tenantId: string;
  generatedAt: string;
  totalServices: number;
  onlineServices: number;
  degradedServices: number;
  standbyServices: number;
  operationalPct: number;
  checks: OperationalCheckSummary;
  steps: OperationalActionStep[];
  aiSummary?: string;
  aiEngine?: 'gemini' | 'deterministic-sre';
};

export type RunRecord = {
  id: string;
  agentId: string;
  agentName: string;
  groupId: string;
  groupTitle: string;
  status: 'success' | 'error';
  durationMs: number;
  timestamp: string;
  summary: string;
  logs: string[];
  prompt?: string;
  deliverables?: string[];
  nextActions?: string[];
  model?: string;
  reflection?: ServiceReflection;
  studioSessionId?: string;
  workflowId?: string;
};

export type StudioFileType = 'pdf' | 'docx' | 'txt' | 'csv';

export type StudioAttachment = {
  id: string;
  name: string;
  fileType: StudioFileType;
  mimeType: string;
  sizeBytes: number;
  extractedText?: string;
  base64Data?: string;
};

export type StudioReasoningStep = {
  title: string;
  detail: string;
  status: 'done' | 'active' | 'pending';
};

export type StudioArtifactSection = {
  type: 'key_value' | 'paragraph' | 'bullets' | 'table';
  heading: string;
  body?: string;
  items?: string[];
  pairs?: Array<{ label: string; value: string }>;
  columns?: string[];
  rows?: string[][];
};

export type StudioArtifact = {
  id: string;
  tabTitle: string;
  documentTitle: string;
  organizationHeader?: string;
  subtitle?: string;
  badge?: string;
  sections: StudioArtifactSection[];
};

export type StudioMessage = {
  id: string;
  role: 'user' | 'assistant';
  timestamp: string;
  content: string;
  attachments?: Array<Pick<StudioAttachment, 'id' | 'name' | 'fileType' | 'sizeBytes'>>;
  reasoningSteps?: StudioReasoningStep[];
  executedCommands?: string[];
  deliverablesCount?: number;
};

export type StudioSession = {
  id: string;
  agentId: string;
  agentName: string;
  groupId: string;
  groupTitle: string;
  createdAt: string;
  updatedAt: string;
  attachments: Array<Pick<StudioAttachment, 'id' | 'name' | 'fileType' | 'sizeBytes'>>;
  messages: StudioMessage[];
  artifacts: StudioArtifact[];
};

export type OrchestratorStats = {
  totalAgents: number;
  activeCount: number;
  runningCount: number;
  successCount: number;
  errorCount: number;
  highlightedCount: number;
  totalRuns: number;
  successRate: number;
  avgDurationMs: number;
};

export type WorkflowStatus = 'active' | 'paused' | 'draft';

export type WorkflowIconKey =
  | 'invoice'
  | 'user'
  | 'shield'
  | 'calendar'
  | 'wallet'
  | 'spark'
  | 'payroll'
  | 'activity'
  | 'cpu';

export type WorkflowItem = {
  id: string;
  name: string;
  integrations: string;
  folder: 'Finance' | 'People ops' | 'IT & access';
  subfolder?: string;
  status: WorkflowStatus;
  statusLabel: string;
  isLive?: boolean;
  icon: WorkflowIconKey;
  sparkline: number[];
  linkedAgentId: string;
  agentId?: string;
  description: string;
  runsCount: number;
};

export type ApprovalStatus = 'pending' | 'approved' | 'declined';

export type ApprovalItem = {
  id: string;
  title: string;
  subtitle: string;
  ageLabel: string;
  locked?: boolean;
  status: ApprovalStatus;
  decidedAt?: string;
  createdAt?: string;
  workflowId?: string;
  agentId?: string;
};

export type TimeframeOption = 'today' | '7d' | '30d';

export type WorkspaceView =
  | 'overview'
  | 'orbit'
  | 'studio'
  | 'claims'
  | 'cafm-settings'
  | 'inventory'
  | 'inventory-settings'
  | 'workflows'
  | 'approvals'
  | 'history'
  | 'services'
  | 'users'
  | 'profile'
  | 'vitrine'
  | 'calculator';

export type SensoriumRubriqueIconKey =
  | 'globe'
  | 'layers'
  | 'compass'
  | 'cpu'
  | 'wrench'
  | 'network'
  | 'shield'
  | 'laptop'
  | 'lock'
  | 'database'
  | 'activity'
  | 'users'
  | 'server'
  | 'target'
  | 'bot'
  | 'factory'
  | 'zap'
  | 'shield-alert'
  | 'plug'
  | 'settings';

export type SensoriumServiceItem = {
  id: string;
  name: string;
  endpoint: string;
  status: 'online' | 'degraded' | 'standby';
  latencyMs: number;
  linkedAgentId: string;
  summary: string;
};

export type SensoriumRubrique = {
  id: string;
  title: string;
  count: number;
  icon: SensoriumRubriqueIconKey;
  pillar:
    | 'Showcase & Solutions'
    | 'Global ERP View'
    | 'Vision Dashboard'
    | '360° Asset Profile'
    | '3D Digital Twin'
    | 'AI Copilot';
  cluster: string;
  description: string;
  services: SensoriumServiceItem[];
};

