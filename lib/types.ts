export type AgentRecord = {
  id: string;
  name: string;
  subtitle: string;
  avatar: string;
  color: string;
  greeting: string;
  systemPrompt: string;
  tone: string;
  customTone: string;
  userTitle: string;
  webEnabled: boolean;
  cliEnabled: boolean;
  skillIds: string[];
  createdAt: string;
  updatedAt: string;
  lastUsedAt: string;
  artifactCount?: number;
};

export type MessageRecord = {
  id: string;
  agentId: string;
  conversationId: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  sources: SearchSource[];
  artifactId?: string | null;
};

export type ConversationRecord = {
  id: string;
  agentId: string;
  title: string;
  preview: string;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
};

export type FileRecord = {
  id: string;
  agentId: string;
  name: string;
  area: "knowledge" | "artifacts";
  mimeType: string;
  size: number;
  diskPath: string;
  extractedText: string;
  createdAt: string;
  updatedAt: string;
};

export type SearchSource = {
  title: string;
  url: string;
  snippet: string;
};

export type CliPolicyLevel = "auto" | "approval" | "denied";

export type CliApprovalRecord = {
  id: string;
  agentId: string;
  conversationId: string;
  userInput: string;
  command: string;
  reason: string;
  risk: string;
  status: "pending" | "approved" | "denied" | "expired";
  createdAt: string;
  resolvedAt?: string | null;
};

export type CliRunRecord = {
  id: string;
  agentId: string;
  conversationId: string;
  command: string;
  policy: CliPolicyLevel;
  status:
    | "queued"
    | "running"
    | "completed"
    | "failed"
    | "cancelled"
    | "timed_out";
  exitCode?: number | null;
  stdout: string;
  stderr: string;
  startedAt?: string | null;
  finishedAt?: string | null;
};

export type AgentDraft = {
  name: string;
  subtitle: string;
  avatar: string;
  color: string;
  greeting: string;
  systemPrompt: string;
  tone: string;
  customTone: string;
  userTitle: string;
  webEnabled: boolean;
  cliEnabled: boolean;
  skillIds: string[];
  mode: "live" | "demo";
};

export type CreateAnswers = {
  scenario: string;
  task: string;
  userTitle: string;
  tone: string;
  customTone?: string;
  webEnabled: boolean;
  cliEnabled: boolean;
  skillIds: string[];
};

export type SkillOption = {
  id: string;
  name: string;
  description: string;
  compatible: boolean;
  reason: string;
  requiresCli: boolean;
};
