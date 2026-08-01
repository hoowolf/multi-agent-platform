import { spawn } from "node:child_process";
import { appendFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { createCliRun, updateCliRun } from "./db";
import { ensureAgentWorkspace } from "./storage";
import type { CliPolicyLevel, CliRunRecord } from "./types";

export type CliStreamEvent = {
  type: "cli";
  runId: string;
  status: CliRunRecord["status"] | "stdout" | "stderr";
  content?: string;
  exitCode?: number | null;
  label?: string;
};

type ExecuteOptions = {
  agentId: string;
  conversationId: string;
  command: string;
  policy: CliPolicyLevel;
  timeoutMs?: number;
  signal?: AbortSignal;
  onEvent: (event: CliStreamEvent) => void;
};

const runtimes = new Map<string, Promise<void>>();
const activeCancels = new Map<string, () => void>();
const activeRunAgents = new Map<string, string>();
const deletingAgents = new Set<string>();
const MAX_CAPTURE_CHARS = 200_000;

function appendCapture(current: string, chunk: string) {
  const next = current + chunk;
  return next.length > MAX_CAPTURE_CHARS ? next.slice(-MAX_CAPTURE_CHARS) : next;
}

function runtimeCommand(command: string) {
  if (process.platform === "win32") {
    return {
      executable: "powershell.exe",
      args: ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", command],
    };
  }
  return { executable: "/bin/sh", args: ["-lc", command] };
}

function restrictedEnvironment(workspace: string) {
  const allowed = ["PATH", "PATHEXT", "SystemRoot", "WINDIR", "ComSpec", "LANG"];
  const environment: NodeJS.ProcessEnv = {
    NODE_ENV: process.env.NODE_ENV || "production",
    LINGGOU_WORKSPACE: workspace,
  };
  for (const key of allowed) {
    if (process.env[key]) environment[key] = process.env[key];
  }
  const temp = path.join(workspace, ".tmp");
  mkdirSync(temp, { recursive: true });
  environment.TEMP = temp;
  environment.TMP = temp;
  return environment;
}

function audit(agentId: string, payload: Record<string, unknown>) {
  const workspace = ensureAgentWorkspace(agentId);
  const logs = path.join(workspace, "logs");
  mkdirSync(logs, { recursive: true });
  appendFileSync(
    path.join(logs, "cli.jsonl"),
    `${JSON.stringify({ at: new Date().toISOString(), ...payload })}\n`,
    "utf8",
  );
}

async function executeNow(options: ExecuteOptions) {
  const timeoutMs = Math.min(Math.max(options.timeoutMs ?? 60_000, 1_000), 10 * 60_000);
  const workspace = ensureAgentWorkspace(options.agentId);
  const run = createCliRun({
    agentId: options.agentId,
    conversationId: options.conversationId,
    command: options.command,
    policy: options.policy,
  });
  options.onEvent({ type: "cli", runId: run.id, status: "queued", label: "命令已进入工作空间队列" });

  const { executable, args } = runtimeCommand(options.command);
  let stdout = "";
  let stderr = "";
  let settled = false;
  let terminalStatus: CliRunRecord["status"] = "failed";
  let exitCode: number | null = null;

  return await new Promise<CliRunRecord>((resolve) => {
    const child = spawn(executable, args, {
      cwd: workspace,
      env: restrictedEnvironment(workspace),
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    updateCliRun(run.id, { status: "running", startedAt: new Date().toISOString() });
    options.onEvent({ type: "cli", runId: run.id, status: "running", label: "正在工作空间中执行" });
    audit(options.agentId, { event: "started", runId: run.id, command: options.command, policy: options.policy });

    const finish = (status: CliRunRecord["status"], code: number | null) => {
      if (settled) return;
      settled = true;
      terminalStatus = status;
      exitCode = code;
      clearTimeout(timer);
      activeCancels.delete(run.id);
      activeRunAgents.delete(run.id);
      options.signal?.removeEventListener("abort", abort);
      const saved = updateCliRun(run.id, {
        status: terminalStatus,
        exitCode,
        stdout,
        stderr,
        finishedAt: new Date().toISOString(),
      });
      audit(options.agentId, { event: "finished", runId: run.id, status: terminalStatus, exitCode });
      options.onEvent({
        type: "cli",
        runId: run.id,
        status: terminalStatus,
        exitCode,
        label:
          terminalStatus === "completed"
            ? `命令执行完成（退出码 ${exitCode ?? 0}）`
            : terminalStatus === "timed_out"
              ? "命令执行超时"
              : terminalStatus === "cancelled"
                ? "命令已取消"
                : `命令执行失败（退出码 ${exitCode ?? "未知"}）`,
      });
      resolve(saved);
    };

    child.stdout.on("data", (value: Buffer) => {
      const content = value.toString("utf8");
      stdout = appendCapture(stdout, content);
      options.onEvent({ type: "cli", runId: run.id, status: "stdout", content });
    });
    child.stderr.on("data", (value: Buffer) => {
      const content = value.toString("utf8");
      stderr = appendCapture(stderr, content);
      options.onEvent({ type: "cli", runId: run.id, status: "stderr", content });
    });
    child.once("error", (error) => {
      stderr = appendCapture(stderr, error.message);
      finish("failed", null);
    });
    child.once("close", (code) => {
      if (settled) return;
      finish(code === 0 ? "completed" : "failed", code);
    });

    const abort = () => {
      if (!settled) {
        child.kill();
        finish("cancelled", null);
      }
    };
    options.signal?.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(() => {
      if (!settled) {
        child.kill();
        finish("timed_out", null);
      }
    }, timeoutMs);
    activeCancels.set(run.id, abort);
    activeRunAgents.set(run.id, options.agentId);
  });
}

export async function executeWorkspaceCommand(options: ExecuteOptions) {
  if (deletingAgents.has(options.agentId)) {
    throw new Error("智能体正在删除，无法启动 CLI 命令");
  }
  const previous = runtimes.get(options.agentId) ?? Promise.resolve();
  let release: () => void = () => undefined;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const queuedTail = previous.catch(() => undefined).then(() => current);
  runtimes.set(options.agentId, queuedTail);
  await previous.catch(() => undefined);
  try {
    if (deletingAgents.has(options.agentId)) {
      throw new Error("智能体正在删除，已取消排队中的 CLI 命令");
    }
    return await executeNow(options);
  } finally {
    release();
    if (runtimes.get(options.agentId) === queuedTail) runtimes.delete(options.agentId);
  }
}

export function cancelWorkspaceCommand(runId: string) {
  const cancel = activeCancels.get(runId);
  if (!cancel) return false;
  cancel();
  return true;
}

export async function beginAgentWorkspaceDeletion(agentId: string, timeoutMs = 10_000) {
  if (deletingAgents.has(agentId)) throw new Error("智能体已在删除中");
  deletingAgents.add(agentId);
  for (const [runId, runAgentId] of activeRunAgents) {
    if (runAgentId === agentId) activeCancels.get(runId)?.();
  }
  const tail = runtimes.get(agentId);
  if (!tail) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      tail.catch(() => undefined),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("CLI 未能在限定时间内停止，智能体未删除")),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function finishAgentWorkspaceDeletion(agentId: string) {
  deletingAgents.delete(agentId);
}
