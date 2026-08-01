import { DatabaseSync } from "node:sqlite";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { embedText, cosineSimilarity } from "./embedding";
import { ensureAgentWorkspace, getDataRoot } from "./storage";
import { snapshotAgentSkills } from "./skills";
import type {
  AgentDraft,
  AgentRecord,
  ConversationRecord,
  CliApprovalRecord,
  CliPolicyLevel,
  CliRunRecord,
  FileRecord,
  MessageRecord,
  SearchSource,
} from "./types";

let database: DatabaseSync | null = null;

function db() {
  if (database) return database;
  mkdirSync(getDataRoot(), { recursive: true });
  database = new DatabaseSync(path.join(getDataRoot(), "linggou.db"));
  database.exec("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;");
  database.exec(`
    CREATE TABLE IF NOT EXISTS agents (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      subtitle TEXT NOT NULL,
      avatar TEXT NOT NULL,
      color TEXT NOT NULL,
      greeting TEXT NOT NULL,
      system_prompt TEXT NOT NULL,
      tone TEXT NOT NULL,
      custom_tone TEXT NOT NULL DEFAULT '',
      user_title TEXT NOT NULL,
      web_enabled INTEGER NOT NULL DEFAULT 1,
      cli_enabled INTEGER NOT NULL DEFAULT 1,
      skill_ids_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      last_used_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
      conversation_id TEXT REFERENCES conversations(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK(role IN ('user','assistant')),
      content TEXT NOT NULL,
      sources_json TEXT NOT NULL DEFAULT '[]',
      artifact_id TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS files (
      id TEXT PRIMARY KEY,
      agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      area TEXT NOT NULL CHECK(area IN ('knowledge','artifacts')),
      mime_type TEXT NOT NULL,
      size INTEGER NOT NULL,
      disk_path TEXT NOT NULL,
      extracted_text TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(agent_id, area, name)
    );
    CREATE TABLE IF NOT EXISTS chunks (
      id TEXT PRIMARY KEY,
      file_id TEXT NOT NULL REFERENCES files(id) ON DELETE CASCADE,
      agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
      content TEXT NOT NULL,
      embedding_json TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS cli_approvals (
      id TEXT PRIMARY KEY,
      agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
      conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      user_input TEXT NOT NULL,
      command TEXT NOT NULL,
      reason TEXT NOT NULL,
      risk TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('pending','approved','denied','expired')),
      created_at TEXT NOT NULL,
      resolved_at TEXT
    );
    CREATE TABLE IF NOT EXISTS cli_runs (
      id TEXT PRIMARY KEY,
      agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
      conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      command TEXT NOT NULL,
      policy TEXT NOT NULL CHECK(policy IN ('auto','approval','denied')),
      status TEXT NOT NULL CHECK(status IN ('queued','running','completed','failed','cancelled','timed_out')),
      exit_code INTEGER,
      stdout TEXT NOT NULL DEFAULT '',
      stderr TEXT NOT NULL DEFAULT '',
      started_at TEXT,
      finished_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_messages_agent_created
      ON messages(agent_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_conversations_agent_updated
      ON conversations(agent_id, updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_files_agent_area
      ON files(agent_id, area);
    CREATE INDEX IF NOT EXISTS idx_chunks_agent
      ON chunks(agent_id);
    CREATE INDEX IF NOT EXISTS idx_cli_approvals_agent_status
      ON cli_approvals(agent_id, status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_cli_runs_agent
      ON cli_runs(agent_id, started_at DESC);
  `);
  const messageColumns = database
    .prepare("PRAGMA table_info(messages)")
    .all() as Array<{ name: string }>;
  if (!messageColumns.some((column) => column.name === "conversation_id")) {
    database.exec(
      "ALTER TABLE messages ADD COLUMN conversation_id TEXT REFERENCES conversations(id) ON DELETE CASCADE",
    );
  }
  const agentColumns = database
    .prepare("PRAGMA table_info(agents)")
    .all() as Array<{ name: string }>;
  if (!agentColumns.some((column) => column.name === "cli_enabled")) {
    database.exec("ALTER TABLE agents ADD COLUMN cli_enabled INTEGER NOT NULL DEFAULT 1");
  }
  if (!agentColumns.some((column) => column.name === "skill_ids_json")) {
    database.exec("ALTER TABLE agents ADD COLUMN skill_ids_json TEXT NOT NULL DEFAULT '[]'");
  }
  database.exec(`
    CREATE INDEX IF NOT EXISTS idx_messages_conversation_created
      ON messages(conversation_id, created_at);
  `);
  migrateLegacyMessages(database);
  database.exec("PRAGMA optimize;");
  return database;
}

function titleFromMessage(content: string) {
  const normalized = content
    .replace(/[#*_`>|\[\]]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return normalized.slice(0, 28) || "新对话";
}

function migrateLegacyMessages(connection: DatabaseSync) {
  const agentRows = connection
    .prepare(
      "SELECT DISTINCT agent_id FROM messages WHERE conversation_id IS NULL",
    )
    .all() as Array<{ agent_id: string }>;
  const firstMessage = connection.prepare(`
    SELECT content, created_at FROM messages
    WHERE agent_id = ? AND conversation_id IS NULL
    ORDER BY CASE role WHEN 'user' THEN 0 ELSE 1 END, created_at ASC
    LIMIT 1
  `);
  const timeRange = connection.prepare(`
    SELECT MIN(created_at) created_at, MAX(created_at) updated_at
    FROM messages WHERE agent_id = ? AND conversation_id IS NULL
  `);
  const insert = connection.prepare(`
    INSERT INTO conversations (id, agent_id, title, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?)
  `);
  const assign = connection.prepare(
    "UPDATE messages SET conversation_id = ? WHERE agent_id = ? AND conversation_id IS NULL",
  );
  for (const { agent_id: agentId } of agentRows) {
    const first = firstMessage.get(agentId) as
      | { content: string; created_at: string }
      | undefined;
    const range = timeRange.get(agentId) as {
      created_at: string | null;
      updated_at: string | null;
    };
    const conversationId = crypto.randomUUID();
    const createdAt = range.created_at || first?.created_at || new Date().toISOString();
    insert.run(
      conversationId,
      agentId,
      titleFromMessage(first?.content || "历史对话"),
      createdAt,
      range.updated_at || createdAt,
    );
    assign.run(conversationId, agentId);
  }
}

type AgentRow = {
  id: string;
  name: string;
  subtitle: string;
  avatar: string;
  color: string;
  greeting: string;
  system_prompt: string;
  tone: string;
  custom_tone: string;
  user_title: string;
  web_enabled: number;
  cli_enabled: number;
  skill_ids_json: string;
  created_at: string;
  updated_at: string;
  last_used_at: string;
  artifact_count?: number;
};

function mapAgent(row: AgentRow): AgentRecord {
  let skillIds: string[] = [];
  try {
    const parsed = JSON.parse(row.skill_ids_json || "[]") as unknown;
    if (Array.isArray(parsed)) skillIds = parsed.filter((item): item is string => typeof item === "string");
  } catch {
    // Invalid legacy config falls back to no skills.
  }
  return {
    id: row.id,
    name: row.name,
    subtitle: row.subtitle,
    avatar: row.avatar,
    color: row.color,
    greeting: row.greeting,
    systemPrompt: row.system_prompt,
    tone: row.tone,
    customTone: row.custom_tone,
    userTitle: row.user_title,
    webEnabled: Boolean(row.web_enabled),
    cliEnabled: Boolean(row.cli_enabled),
    skillIds,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastUsedAt: row.last_used_at,
    artifactCount: Number(row.artifact_count ?? 0),
  };
}

export function listAgents() {
  const rows = db()
    .prepare(`
      SELECT agents.*,
        (SELECT COUNT(*) FROM files
          WHERE files.agent_id = agents.id AND files.area = 'artifacts') artifact_count
      FROM agents ORDER BY last_used_at DESC
    `)
    .all() as AgentRow[];
  return rows.map(mapAgent);
}

export function getAgent(id: string) {
  const row = db()
    .prepare(`
      SELECT agents.*,
        (SELECT COUNT(*) FROM files
          WHERE files.agent_id = agents.id AND files.area = 'artifacts') artifact_count
      FROM agents WHERE agents.id = ?
    `)
    .get(id) as AgentRow | undefined;
  return row ? mapAgent(row) : null;
}

export function createAgent(draft: AgentDraft) {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  snapshotAgentSkills(id, draft.skillIds || [], draft.cliEnabled);
  db()
    .prepare(`
      INSERT INTO agents (
        id, name, subtitle, avatar, color, greeting, system_prompt, tone,
        custom_tone, user_title, web_enabled, cli_enabled, skill_ids_json,
        created_at, updated_at, last_used_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      id,
      draft.name,
      draft.subtitle,
      draft.avatar,
      draft.color,
      draft.greeting,
      draft.systemPrompt,
      draft.tone,
      draft.customTone,
      draft.userTitle,
      draft.webEnabled ? 1 : 0,
      draft.cliEnabled ? 1 : 0,
      JSON.stringify(draft.skillIds || []),
      now,
      now,
      now,
    );
  const workspace = ensureAgentWorkspace(id);
  writeFileSync(
    path.join(workspace, "config.json"),
    JSON.stringify({ id, ...draft, createdAt: now }, null, 2),
    "utf8",
  );
  return getAgent(id)!;
}

export function updateAgent(
  id: string,
  updates: Partial<
    Pick<
      AgentRecord,
      | "name"
      | "avatar"
      | "tone"
      | "customTone"
      | "webEnabled"
      | "cliEnabled"
      | "skillIds"
      | "systemPrompt"
    >
  >,
) {
  const current = getAgent(id);
  if (!current) return null;
  const next = { ...current, ...updates, updatedAt: new Date().toISOString() };
  snapshotAgentSkills(id, next.skillIds, next.cliEnabled);
  db()
    .prepare(`
      UPDATE agents SET name = ?, avatar = ?, tone = ?, custom_tone = ?,
        web_enabled = ?, cli_enabled = ?, skill_ids_json = ?, system_prompt = ?,
        updated_at = ? WHERE id = ?
    `)
    .run(
      next.name,
      next.avatar,
      next.tone,
      next.customTone,
      next.webEnabled ? 1 : 0,
      next.cliEnabled ? 1 : 0,
      JSON.stringify(next.skillIds),
      next.systemPrompt,
      next.updatedAt,
      id,
    );
  const workspace = ensureAgentWorkspace(id);
  writeFileSync(path.join(workspace, "config.json"), JSON.stringify(next, null, 2), "utf8");
  return getAgent(id);
}

export function touchAgent(id: string) {
  db()
    .prepare("UPDATE agents SET last_used_at = ? WHERE id = ?")
    .run(new Date().toISOString(), id);
}

export function deleteAgentRecord(id: string) {
  const current = getAgent(id);
  if (!current) return null;
  db().prepare("DELETE FROM agents WHERE id = ?").run(id);
  return current;
}

type MessageRow = {
  id: string;
  agent_id: string;
  conversation_id: string;
  role: "user" | "assistant";
  content: string;
  sources_json: string;
  artifact_id?: string | null;
  created_at: string;
};

function mapMessage(row: MessageRow): MessageRecord {
  return {
    id: row.id,
    agentId: row.agent_id,
    conversationId: row.conversation_id,
    role: row.role,
    content: row.content,
    sources: JSON.parse(row.sources_json || "[]") as SearchSource[],
    artifactId: row.artifact_id,
    createdAt: row.created_at,
  };
}

type ConversationRow = {
  id: string;
  agent_id: string;
  title: string;
  preview?: string | null;
  message_count?: number;
  created_at: string;
  updated_at: string;
};

function mapConversation(row: ConversationRow): ConversationRecord {
  return {
    id: row.id,
    agentId: row.agent_id,
    title: row.title,
    preview: row.preview || "还没有消息",
    messageCount: Number(row.message_count || 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listConversations(agentId: string) {
  const rows = db()
    .prepare(`
      SELECT conversations.*,
        (SELECT content FROM messages
          WHERE messages.conversation_id = conversations.id
          ORDER BY messages.created_at DESC LIMIT 1) preview,
        (SELECT COUNT(*) FROM messages
          WHERE messages.conversation_id = conversations.id) message_count
      FROM conversations
      WHERE conversations.agent_id = ?
      ORDER BY conversations.updated_at DESC
    `)
    .all(agentId) as ConversationRow[];
  return rows.map(mapConversation);
}

export function getConversation(id: string, agentId: string) {
  const row = db()
    .prepare(`
      SELECT conversations.*,
        (SELECT content FROM messages
          WHERE messages.conversation_id = conversations.id
          ORDER BY messages.created_at DESC LIMIT 1) preview,
        (SELECT COUNT(*) FROM messages
          WHERE messages.conversation_id = conversations.id) message_count
      FROM conversations
      WHERE conversations.id = ? AND conversations.agent_id = ?
    `)
    .get(id, agentId) as ConversationRow | undefined;
  return row ? mapConversation(row) : null;
}

export function createConversation(agentId: string, title = "新对话") {
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  db()
    .prepare(`
      INSERT INTO conversations (id, agent_id, title, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?)
    `)
    .run(id, agentId, title.trim().slice(0, 60) || "新对话", now, now);
  touchAgent(agentId);
  return getConversation(id, agentId)!;
}

export function deleteConversation(id: string, agentId: string) {
  const conversation = getConversation(id, agentId);
  if (!conversation) return null;
  db()
    .prepare("DELETE FROM conversations WHERE id = ? AND agent_id = ?")
    .run(id, agentId);
  touchAgent(agentId);
  return conversation;
}

export function listMessages(
  agentId: string,
  conversationId: string,
  limit = 40,
) {
  const rows = db()
    .prepare(`
      SELECT * FROM (
        SELECT * FROM messages
        WHERE agent_id = ? AND conversation_id = ?
        ORDER BY created_at DESC LIMIT ?
      ) ORDER BY created_at ASC
    `)
    .all(agentId, conversationId, limit) as MessageRow[];
  return rows.map(mapMessage);
}

export function addMessage(
  agentId: string,
  conversationId: string,
  role: "user" | "assistant",
  content: string,
  sources: SearchSource[] = [],
  artifactId?: string,
) {
  const row: MessageRow = {
    id: crypto.randomUUID(),
    agent_id: agentId,
    conversation_id: conversationId,
    role,
    content,
    sources_json: JSON.stringify(sources),
    artifact_id: artifactId,
    created_at: new Date().toISOString(),
  };
  db()
    .prepare(`
      INSERT INTO messages
        (id, agent_id, conversation_id, role, content, sources_json, artifact_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      row.id,
      row.agent_id,
      row.conversation_id,
      row.role,
      row.content,
      row.sources_json,
      row.artifact_id ?? null,
      row.created_at,
    );
  db()
    .prepare(`
      UPDATE conversations SET
        title = CASE WHEN title = '新对话' AND ? = 'user' THEN ? ELSE title END,
        updated_at = ?
      WHERE id = ? AND agent_id = ?
    `)
    .run(
      role,
      titleFromMessage(content),
      row.created_at,
      conversationId,
      agentId,
    );
  touchAgent(agentId);
  return mapMessage(row);
}

type FileRow = {
  id: string;
  agent_id: string;
  name: string;
  area: "knowledge" | "artifacts";
  mime_type: string;
  size: number;
  disk_path: string;
  extracted_text: string;
  created_at: string;
  updated_at: string;
};

function mapFile(row: FileRow): FileRecord {
  return {
    id: row.id,
    agentId: row.agent_id,
    name: row.name,
    area: row.area,
    mimeType: row.mime_type,
    size: Number(row.size),
    diskPath: row.disk_path,
    extractedText: row.extracted_text,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listFiles(agentId: string) {
  return (
    db()
      .prepare("SELECT * FROM files WHERE agent_id = ? ORDER BY updated_at DESC")
      .all(agentId) as FileRow[]
  ).map(mapFile);
}

export function getFile(id: string, agentId: string) {
  const row = db()
    .prepare("SELECT * FROM files WHERE id = ? AND agent_id = ?")
    .get(id, agentId) as FileRow | undefined;
  return row ? mapFile(row) : null;
}

export function totalFileBytes(agentId: string) {
  const row = db()
    .prepare("SELECT COALESCE(SUM(size), 0) total FROM files WHERE agent_id = ?")
    .get(agentId) as { total: number };
  return Number(row.total);
}

export function addFile(record: Omit<FileRecord, "id" | "createdAt" | "updatedAt">) {
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  db()
    .prepare(`
      INSERT INTO files
        (id, agent_id, name, area, mime_type, size, disk_path, extracted_text, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(agent_id, area, name) DO UPDATE SET
        mime_type = excluded.mime_type,
        size = excluded.size,
        disk_path = excluded.disk_path,
        extracted_text = excluded.extracted_text,
        updated_at = excluded.updated_at
    `)
    .run(
      id,
      record.agentId,
      record.name,
      record.area,
      record.mimeType,
      record.size,
      record.diskPath,
      record.extractedText,
      now,
      now,
    );
  const saved = db()
    .prepare("SELECT * FROM files WHERE agent_id = ? AND area = ? AND name = ?")
    .get(record.agentId, record.area, record.name) as FileRow;
  return mapFile(saved);
}

export function replaceChunks(
  agentId: string,
  fileId: string,
  chunks: Array<{ content: string; embedding: number[] }>,
) {
  const connection = db();
  connection.prepare("DELETE FROM chunks WHERE file_id = ?").run(fileId);
  const insert = connection.prepare(
    "INSERT INTO chunks (id, file_id, agent_id, content, embedding_json) VALUES (?, ?, ?, ?, ?)",
  );
  for (const chunk of chunks) {
    insert.run(
      crypto.randomUUID(),
      fileId,
      agentId,
      chunk.content,
      JSON.stringify(chunk.embedding),
    );
  }
}

export function retrieveKnowledge(agentId: string, query: string, limit = 4) {
  const queryVector = embedText(query);
  const rows = db()
    .prepare(`
      SELECT chunks.content, chunks.embedding_json, files.name
      FROM chunks JOIN files ON files.id = chunks.file_id
      WHERE chunks.agent_id = ?
    `)
    .all(agentId) as Array<{
    content: string;
    embedding_json: string;
    name: string;
  }>;
  return rows
    .map((row) => ({
      fileName: row.name,
      content: row.content,
      score: cosineSimilarity(
        queryVector,
        JSON.parse(row.embedding_json) as number[],
      ),
    }))
    .filter((row) => row.score > 0.03)
    .sort((left, right) => right.score - left.score)
    .slice(0, limit);
}

export function deleteFileRecord(id: string, agentId: string) {
  const record = getFile(id, agentId);
  if (!record) return null;
  db().prepare("DELETE FROM files WHERE id = ? AND agent_id = ?").run(id, agentId);
  return record;
}

type CliApprovalRow = {
  id: string;
  agent_id: string;
  conversation_id: string;
  user_input: string;
  command: string;
  reason: string;
  risk: string;
  status: CliApprovalRecord["status"];
  created_at: string;
  resolved_at: string | null;
};

function mapCliApproval(row: CliApprovalRow): CliApprovalRecord {
  return {
    id: row.id,
    agentId: row.agent_id,
    conversationId: row.conversation_id,
    userInput: row.user_input,
    command: row.command,
    reason: row.reason,
    risk: row.risk,
    status: row.status,
    createdAt: row.created_at,
    resolvedAt: row.resolved_at,
  };
}

export function createCliApproval(input: {
  agentId: string;
  conversationId: string;
  userInput: string;
  command: string;
  reason: string;
  risk: string;
}) {
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  db()
    .prepare(`
      INSERT INTO cli_approvals
        (id, agent_id, conversation_id, user_input, command, reason, risk, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)
    `)
    .run(
      id,
      input.agentId,
      input.conversationId,
      input.userInput,
      input.command,
      input.reason,
      input.risk,
      createdAt,
    );
  return getCliApproval(id, input.agentId)!;
}

export function getCliApproval(id: string, agentId: string) {
  const row = db()
    .prepare("SELECT * FROM cli_approvals WHERE id = ? AND agent_id = ?")
    .get(id, agentId) as CliApprovalRow | undefined;
  return row ? mapCliApproval(row) : null;
}

export function resolveCliApproval(
  id: string,
  agentId: string,
  status: "approved" | "denied" | "expired",
) {
  const approval = getCliApproval(id, agentId);
  if (!approval || approval.status !== "pending") return null;
  db()
    .prepare(`
      UPDATE cli_approvals SET status = ?, resolved_at = ?
      WHERE id = ? AND agent_id = ? AND status = 'pending'
    `)
    .run(status, new Date().toISOString(), id, agentId);
  return getCliApproval(id, agentId);
}

type CliRunRow = {
  id: string;
  agent_id: string;
  conversation_id: string;
  command: string;
  policy: CliPolicyLevel;
  status: CliRunRecord["status"];
  exit_code: number | null;
  stdout: string;
  stderr: string;
  started_at: string | null;
  finished_at: string | null;
};

function mapCliRun(row: CliRunRow): CliRunRecord {
  return {
    id: row.id,
    agentId: row.agent_id,
    conversationId: row.conversation_id,
    command: row.command,
    policy: row.policy,
    status: row.status,
    exitCode: row.exit_code,
    stdout: row.stdout,
    stderr: row.stderr,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
  };
}

export function createCliRun(input: {
  agentId: string;
  conversationId: string;
  command: string;
  policy: CliPolicyLevel;
}) {
  const id = crypto.randomUUID();
  db()
    .prepare(`
      INSERT INTO cli_runs (id, agent_id, conversation_id, command, policy, status)
      VALUES (?, ?, ?, ?, ?, 'queued')
    `)
    .run(id, input.agentId, input.conversationId, input.command, input.policy);
  return getCliRun(id)!;
}

export function getCliRun(id: string) {
  const row = db().prepare("SELECT * FROM cli_runs WHERE id = ?").get(id) as
    | CliRunRow
    | undefined;
  return row ? mapCliRun(row) : null;
}

export function updateCliRun(
  id: string,
  update: Partial<
    Pick<CliRunRecord, "status" | "exitCode" | "stdout" | "stderr" | "startedAt" | "finishedAt">
  >,
) {
  const current = getCliRun(id);
  if (!current) throw new Error("CLI 运行记录不存在");
  db()
    .prepare(`
      UPDATE cli_runs SET status = ?, exit_code = ?, stdout = ?, stderr = ?, started_at = ?, finished_at = ?
      WHERE id = ?
    `)
    .run(
      update.status ?? current.status,
      update.exitCode === undefined ? current.exitCode ?? null : update.exitCode,
      update.stdout ?? current.stdout,
      update.stderr ?? current.stderr,
      update.startedAt === undefined ? current.startedAt ?? null : update.startedAt,
      update.finishedAt === undefined ? current.finishedAt ?? null : update.finishedAt,
      id,
    );
  return getCliRun(id)!;
}

export function listCliRuns(agentId: string, limit = 20) {
  return (
    db()
      .prepare("SELECT * FROM cli_runs WHERE agent_id = ? ORDER BY COALESCE(started_at, '') DESC LIMIT ?")
      .all(agentId, limit) as CliRunRow[]
  ).map(mapCliRun);
}

export function closeDatabase() {
  if (!database) return;
  try {
    database.exec("PRAGMA wal_checkpoint(TRUNCATE);");
  } finally {
    database.close();
    database = null;
  }
}
