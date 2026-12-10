export type AIProvider =
  | "google"
  | "cohere"
  | "nvidia"
  | "openrouter"
  | "xkiro"
  | "agnes";

export type OpenAICompatProvider = Exclude<AIProvider, "google">;
export type GeminiKeyMode = "vertex-express" | "ai-studio" | "missing";
export type GeminiSurface = "ai-studio" | "vertex-express";

export interface ModelProbeFailure {
  id: string;
  provider?: AIProvider;
  status?: number;
  reason: string;
}

export interface ProviderStatusSummary {
  provider: AIProvider;
  label: string;
  configured: boolean;
  working: boolean;
  workingCount: number;
  error?: string;
}

export type PlanTier = "free" | "pro" | "ultra";

export interface ModelConfig {
  id: string;
  name: string;
  provider: AIProvider;
  contextWindow: number;
  supportsVision: boolean;
  supportsThinking: boolean;
  supportsTools: boolean;
  description: string;
  badge?: string;
  minPlan: PlanTier;
  costPer1MInputUsd: number;
  costPer1MOutputUsd: number;
}

export interface BillingStatus {
  planTier: PlanTier;
  subscriptionStatus: string;
  dailyTokenBudget: number;
  tokensUsedToday: number;
  bonusTokens: number;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  razorpayConfigured: boolean;
  razorpayKeyId: string | null;
  hasActiveSubscription: boolean;
  authenticated: boolean;
}

export interface McpToolSchema {
  type: "object";
  properties?: Record<string, Record<string, unknown>>;
  required?: string[];
  additionalProperties?: boolean;
}

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: McpToolSchema;
}

export type McpTransport = "streamable-http" | "sse";
export type McpApprovalMode = "ask" | "auto";

export interface McpServerConfig {
  id: string;
  name: string;
  url: string;
  transport: McpTransport;
  authHeaderName?: string;
  hasAuthToken?: boolean;
  authToken?: string;
  isEnabled: boolean;
  cachedTools: McpToolDefinition[];
  lastSyncedAt?: string | null;
}

export interface ToolCallRecord {
  id: string;
  approvalId?: string;
  serverName: string;
  toolName: string;
  args: Record<string, unknown>;
  result?: string;
  status: "awaiting_approval" | "running" | "completed" | "denied" | "error";
  durationMs?: number;
}

export interface Attachment {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  storagePath?: string;
  signedUrl?: string;
  base64Data?: string;
  extractedText?: string;
  documentId?: string;
}

export interface ProjectDocument {
  id: string;
  projectId: string | null;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  chunkCount: number;
  createdAt: string;
}

export interface Citation {
  title: string;
  url: string;
  snippet?: string;
  source?: string;
}

export type ArtifactType = "html" | "svg" | "react" | "mermaid" | "markdown" | "code";

export interface ArtifactItem {
  id: string;
  identifier: string;
  title: string;
  type: ArtifactType;
  language: string;
  content: string;
  version: number;
  messageId: string;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  parentId: string | null;
  role: "user" | "assistant" | "system";
  content: string;
  thinkingContent?: string;
  thinkingDurationMs?: number;
  model?: string;
  attachments?: Attachment[];
  citations?: Citation[];
  artifacts?: ArtifactItem[];
  toolCalls?: ToolCallRecord[];
  tokenCount?: number;
  createdAt: string;
}

export interface Conversation {
  id: string;
  projectId: string | null;
  title: string;
  model: string;
  isPinned?: boolean;
  isArchived?: boolean;
  updatedAt: string;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  systemInstructions: string;
  color: string;
  documentCount?: number;
  updatedAt: string;
}

export type WritingStyleId = "normal" | "concise" | "explanatory" | "formal" | "technical" | "custom";

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  avatarUrl?: string;
  customMemory: string;
  writingStyle: WritingStyleId;
  customStylePrompt: string;
  planTier: PlanTier;
  dailyTokenBudget: number;
  tokensUsedToday: number;
  bonusTokens: number;
}

export interface StreamEvent {
  type:
    | "thinking"
    | "text"
    | "citation"
    | "tool_approval_required"
    | "tool_call"
    | "tool_result"
    | "usage"
    | "error"
    | "done";
  delta?: string;
  citation?: Citation;
  toolCall?: ToolCallRecord;
  tokens?: { input: number; output: number };
  error?: string;
}

export interface AnalyticsSummary {
  currency: "INR";
  exchangeRateInr: number;
  totalTokens14d: number;
  estimatedCostInr14d: number;
  tokensUsedToday: number;
  dailyTokenBudget: number;
  bonusTokens: number;
  dailySeries: Array<{ date: string; tokens: number; costInr: number }>;
  byModel: Array<{ model: string; inputTokens: number; outputTokens: number; costInr: number }>;
  mcpStats: {
    totalCalls: number;
    successRate: number;
    avgDurationMs: number;
    recentLogs: Array<{
      id: string;
      toolName: string;
      status: string;
      durationMs: number;
      createdAt: string;
    }>;
  };
}
