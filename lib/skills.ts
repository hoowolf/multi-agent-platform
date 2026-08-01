import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  copyFileSync,
  writeFileSync,
} from "node:fs";
import { createHash } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { ensureAgentWorkspace } from "./storage";
import type { SkillOption } from "./types";

type CatalogSkill = SkillOption & { sourcePath: string };
type SnapshotEntry = Pick<CatalogSkill, "id" | "name" | "description" | "requiresCli"> & {
  folder: string;
};

const MAX_SKILL_FILES = 80;
const MAX_SKILL_BYTES = 2 * 1024 * 1024;
const MAX_PROMPT_CHARS = 60_000;
const UNSUPPORTED_INSTRUCTIONS =
  /\b(mcp__|node_repl|image_gen|view_image|codex_apps|request_plugin_install|computer use|control chrome|control-in-app-browser)\b|app:\/\//iu;

function readFrontmatter(source: string) {
  const match = source.match(/^---\s*\r?\n([\s\S]*?)\r?\n---/u);
  const values: Record<string, string> = {};
  for (const line of match?.[1]?.split(/\r?\n/u) ?? []) {
    const pair = line.match(/^([\w-]+):\s*["']?(.*?)["']?\s*$/u);
    if (pair) values[pair[1]] = pair[2];
  }
  return values;
}

function inspectTree(root: string) {
  let files = 0;
  let bytes = 0;
  let hasScripts = false;
  let unsafe = false;
  const visit = (directory: string) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const target = path.join(directory, entry.name);
      if (entry.isSymbolicLink()) {
        unsafe = true;
        continue;
      }
      if (entry.isDirectory()) {
        if (entry.name === "scripts") hasScripts = true;
        visit(target);
      } else if (entry.isFile()) {
        const stat = lstatSync(target);
        files += 1;
        bytes += stat.size;
        if (/\.(?:js|mjs|cjs|ts|py|ps1|sh|bat|cmd)$/iu.test(entry.name)) hasScripts = true;
      }
      if (files > MAX_SKILL_FILES || bytes > MAX_SKILL_BYTES) return;
    }
  };
  visit(root);
  return { files, bytes, hasScripts, unsafe };
}

function roots() {
  return [
    { prefix: "workspace", root: path.resolve(process.cwd(), "..", ".agents", "skills") },
    { prefix: "codex", root: path.join(os.homedir(), ".codex", "skills") },
    { prefix: "agents", root: path.join(os.homedir(), ".agents", "skills") },
  ];
}

function discoverSkillDirectories(root: string, depth = 0): string[] {
  if (!existsSync(root) || depth > 4) return [];
  if (existsSync(path.join(root, "SKILL.md"))) return [root];
  const found: string[] = [];
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.isSymbolicLink() || entry.name === ".system") continue;
    found.push(...discoverSkillDirectories(path.join(root, entry.name), depth + 1));
  }
  return found;
}

function catalog(): CatalogSkill[] {
  const skills: CatalogSkill[] = [];
  const seen = new Set<string>();
  for (const source of roots()) {
    for (const directory of discoverSkillDirectories(source.root)) {
      const relative = path.relative(source.root, directory).split(path.sep).join("/");
      const id = `${source.prefix}:${relative}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const instructions = readFileSync(path.join(directory, "SKILL.md"), "utf8");
      const metadata = readFrontmatter(instructions);
      const tree = inspectTree(directory);
      let reason = "与当前文本、搜索和 CLI 运行时兼容";
      let compatible = true;
      if (tree.unsafe) {
        compatible = false;
        reason = "包含符号链接，无法安全快照";
      } else if (tree.files > MAX_SKILL_FILES || tree.bytes > MAX_SKILL_BYTES) {
        compatible = false;
        reason = "Skill 超过 80 个文件或 2 MB 的安全上限";
      } else if (UNSUPPORTED_INSTRUCTIONS.test(instructions)) {
        compatible = false;
        reason = "依赖当前运行时不支持的专用工具";
      } else if (/^\s*Run a `?\/[\w-]+/mu.test(instructions)) {
        compatible = false;
        reason = "依赖当前运行时不支持的斜杠工作流";
      }
      skills.push({
        id,
        name: metadata.name || path.basename(directory),
        description: metadata.description || "本机 Skill",
        compatible,
        reason,
        requiresCli: tree.hasScripts,
        sourcePath: directory,
      });
    }
  }
  return skills.sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
}

export function listSkillOptions(): SkillOption[] {
  return catalog().map((skill) => ({
    id: skill.id,
    name: skill.name,
    description: skill.description,
    compatible: skill.compatible,
    reason: skill.reason,
    requiresCli: skill.requiresCli,
  }));
}

function snapshotFolder(id: string) {
  return createHash("sha256").update(id).digest("hex").slice(0, 16);
}

function copyTree(source: string, target: string) {
  mkdirSync(target, { recursive: true });
  for (const entry of readdirSync(source, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) throw new Error("Skill 包含不安全的符号链接");
    const from = path.join(source, entry.name);
    const to = path.join(target, entry.name);
    if (entry.isDirectory()) copyTree(from, to);
    else if (entry.isFile()) copyFileSync(from, to);
  }
}

export function snapshotAgentSkills(agentId: string, skillIds: string[], cliEnabled: boolean) {
  const available = new Map(catalog().map((skill) => [skill.id, skill]));
  const selected = [...new Set(skillIds)].map((id) => {
    const skill = available.get(id);
    if (!skill) throw new Error(`Skill 不存在：${id}`);
    if (!skill.compatible) throw new Error(`Skill 不兼容：${skill.name}`);
    if (skill.requiresCli && !cliEnabled) throw new Error(`Skill “${skill.name}”需要启用 CLI`);
    return skill;
  });
  const root = path.join(ensureAgentWorkspace(agentId), "skills");
  rmSync(root, { recursive: true, force: true });
  mkdirSync(root, { recursive: true });
  const manifest: SnapshotEntry[] = selected.map((skill) => {
    const folder = snapshotFolder(skill.id);
    copyTree(skill.sourcePath, path.join(root, folder));
    return {
      id: skill.id,
      name: skill.name,
      description: skill.description,
      requiresCli: skill.requiresCli,
      folder,
    };
  });
  writeFileSync(path.join(root, "manifest.json"), JSON.stringify(manifest, null, 2), "utf8");
  return manifest;
}

function markdownFiles(root: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) continue;
    const target = path.join(root, entry.name);
    if (entry.isDirectory()) results.push(...markdownFiles(target));
    else if (entry.isFile() && /\.md$/iu.test(entry.name)) results.push(target);
  }
  return results;
}

export function loadAgentSkillInstructions(agentId: string) {
  const root = path.join(ensureAgentWorkspace(agentId), "skills");
  const manifestPath = path.join(root, "manifest.json");
  if (!existsSync(manifestPath)) return "未配置 Skill。";
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as SnapshotEntry[];
  let output = "";
  for (const skill of manifest) {
    const directory = path.join(root, skill.folder);
    const files = markdownFiles(directory).sort((a, b) =>
      (path.basename(a) === "SKILL.md" ? -1 : 0) - (path.basename(b) === "SKILL.md" ? -1 : 0),
    );
    const content = files
      .map((file) => `\n--- ${path.relative(directory, file)} ---\n${readFileSync(file, "utf8")}`)
      .join("")
      .slice(0, 32_000);
    output += `\n\n## Skill: ${skill.name}\n工作区路径：skills/${skill.folder}\n${content}`;
    if (output.length >= MAX_PROMPT_CHARS) break;
  }
  return output.slice(0, MAX_PROMPT_CHARS) || "未配置 Skill。";
}
