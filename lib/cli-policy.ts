import type { CliPolicyLevel } from "./types";

export type CliPolicyDecision = {
  level: CliPolicyLevel;
  risk: "read" | "write" | "network" | "process" | "destructive" | "escape";
  reason: string;
};

const ESCAPE_PATTERNS = [
  /(^|[\s'"`])\.\.[\\/]/,
  /(^|[\s'"`])~[\\/]/,
  /(^|[\s'"`])[a-zA-Z]:[\\/]/,
  /(^|[\s'"`])\\\\/,
  /\$(?:env:)?(?:HOME|USERPROFILE|HOMEDRIVE|HOMEPATH|APPDATA|LOCALAPPDATA|PROGRAMDATA|SYSTEMROOT)/i,
  /%(?:HOME|USERPROFILE|HOMEDRIVE|HOMEPATH|APPDATA|LOCALAPPDATA|PROGRAMDATA|SYSTEMROOT)%/i,
  /(?:^|\s)(?:env|printenv|set)(?:\s|$)|Get-ChildItem\s+Env:/i,
];

const DESTRUCTIVE =
  /(?:^|[\s;&|])(?:rm|rmdir|del|erase|Remove-Item|Clear-Content|format|diskpart|shutdown|reboot|taskkill|Stop-Process|reg\s+(?:delete|add))\b/i;
const NETWORK =
  /(?:^|[\s;&|])(?:curl|wget|Invoke-WebRequest|Invoke-RestMethod|ssh|scp|ftp|npm\s+(?:install|i|add|publish)|pnpm\s+(?:install|add)|yarn\s+add|pip\s+install|git\s+(?:clone|fetch|pull|push))\b/i;
const LONG_RUNNING =
  /(?:^|[\s;&|])(?:npm|pnpm|yarn)\s+(?:run\s+)?(?:dev|start|serve)|python(?:3)?\s+-m\s+http\.server|next\s+dev|vite(?:\s|$)/i;

function firstWords(command: string) {
  return command
    .trim()
    .replace(/^&\s*/, "")
    .split(/\s+/)
    .slice(0, 3)
    .map((part) => part.replace(/^['"]|['"]$/g, ""));
}

function isAutoReadOnly(command: string) {
  if (/[;&|><\r\n]/.test(command)) return false;
  if (/--pre(?:=|\s)|--ext-diff|--textconv|--config-env|--exec-path|(?:^|\s)-c(?:\s|$)/i.test(command)) {
    return false;
  }
  const [first = "", second = ""] = firstWords(command);
  const executable = first.toLowerCase();
  const subcommand = second.toLowerCase();
  if (
    [
      "pwd",
      "ls",
      "dir",
      "tree",
      "type",
      "where",
      "rg",
      "get-location",
      "get-childitem",
      "get-content",
      "select-string",
    ].includes(executable)
  ) {
    return true;
  }
  if (executable === "git") {
    return ["status", "diff", "log", "show", "branch", "rev-parse"].includes(subcommand);
  }
  if (["node", "npm", "python", "python3"].includes(executable)) {
    return /^(?:node|npm|python|python3)\s+(?:--version|-v|version)\s*$/i.test(command.trim());
  }
  return false;
}

export function evaluateCliCommand(command: string): CliPolicyDecision {
  const normalized = command.trim();
  if (!normalized) {
    return { level: "denied", risk: "escape", reason: "命令不能为空" };
  }
  if (normalized.length > 4_000 || normalized.includes("\0")) {
    return { level: "denied", risk: "escape", reason: "命令长度或字符不合法" };
  }
  if (ESCAPE_PATTERNS.some((pattern) => pattern.test(normalized))) {
    return {
      level: "denied",
      risk: "escape",
      reason: "目录型 MVP 禁止绝对路径、父目录跳转和宿主机环境变量",
    };
  }
  if (isAutoReadOnly(normalized)) {
    return { level: "auto", risk: "read", reason: "只读白名单命令" };
  }
  if (DESTRUCTIVE.test(normalized)) {
    return { level: "approval", risk: "destructive", reason: "删除或系统修改命令需要一次性批准" };
  }
  if (NETWORK.test(normalized)) {
    return { level: "approval", risk: "network", reason: "联网或依赖安装命令需要一次性批准" };
  }
  if (LONG_RUNNING.test(normalized)) {
    return { level: "approval", risk: "process", reason: "启动服务或长时进程需要一次性批准" };
  }
  return { level: "approval", risk: "write", reason: "非只读白名单命令需要一次性批准" };
}
