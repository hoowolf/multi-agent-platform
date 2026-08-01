import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

const pointerPath = path.join(process.cwd(), ".linggou-location.json");
let cachedRoot: string | null = null;

function configuredRoot() {
  const fromEnv = process.env.LINGGOU_DATA_DIR?.trim();
  if (fromEnv) return path.resolve(fromEnv);
  try {
    const parsed = JSON.parse(readFileSync(pointerPath, "utf8")) as {
      dataDir?: string;
    };
    if (parsed.dataDir) return path.resolve(parsed.dataDir);
  } catch {
    // First run: the pointer file is intentionally absent.
  }
  return path.join(process.cwd(), ".linggou");
}

export function getDataRoot() {
  cachedRoot ??= configuredRoot();
  mkdirSync(cachedRoot, { recursive: true });
  return cachedRoot;
}

export function setDataRoot(nextRoot: string) {
  const resolved = path.resolve(nextRoot);
  writeFileSync(pointerPath, JSON.stringify({ dataDir: resolved }, null, 2), "utf8");
  cachedRoot = resolved;
  mkdirSync(resolved, { recursive: true });
  return resolved;
}

export function getAgentWorkspace(agentId: string) {
  if (!/^[a-zA-Z0-9-]+$/.test(agentId)) {
    throw new Error("无效的智能体标识");
  }
  return path.join(getDataRoot(), "agents", agentId);
}

export function ensureAgentWorkspace(agentId: string) {
  const root = getAgentWorkspace(agentId);
  mkdirSync(path.join(root, "knowledge"), { recursive: true });
  mkdirSync(path.join(root, "artifacts"), { recursive: true });
  return root;
}

export function deleteAgentWorkspace(agentId: string) {
  const workspace = path.resolve(getAgentWorkspace(agentId));
  const agentsRoot = path.resolve(getDataRoot(), "agents");
  if (path.dirname(workspace) !== agentsRoot) {
    throw new Error("拒绝删除智能体目录之外的路径");
  }
  rmSync(workspace, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
}

export type StagedAgentWorkspace = { original: string; staged: string };

export function stageAgentWorkspaceDeletion(agentId: string): StagedAgentWorkspace | null {
  const original = path.resolve(getAgentWorkspace(agentId));
  const agentsRoot = path.resolve(getDataRoot(), "agents");
  if (path.dirname(original) !== agentsRoot) {
    throw new Error("拒绝移动智能体目录之外的路径");
  }
  if (!existsSync(original)) return null;
  const staged = path.join(agentsRoot, `.deleting-${agentId}-${crypto.randomUUID()}`);
  renameSync(original, staged);
  return { original, staged };
}

export function restoreStagedAgentWorkspace(stage: StagedAgentWorkspace | null) {
  if (stage && existsSync(stage.staged) && !existsSync(stage.original)) {
    renameSync(stage.staged, stage.original);
  }
}

export function purgeStagedAgentWorkspace(stage: StagedAgentWorkspace | null) {
  if (!stage) return;
  const agentsRoot = path.resolve(getDataRoot(), "agents");
  if (path.dirname(path.resolve(stage.staged)) !== agentsRoot) {
    throw new Error("拒绝清理智能体目录之外的路径");
  }
  rmSync(stage.staged, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
}

export function safeFileName(input: string) {
  const base = path.basename(input).replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_");
  return base.slice(0, 120) || "未命名文件";
}
