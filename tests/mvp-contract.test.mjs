import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

async function source(relativePath) {
  return readFile(new URL(relativePath, root), "utf8");
}

test("ships the complete local-first product surface", async () => {
  const [page, app, css, packageJson, envExample, hosting] = await Promise.all([
    source("app/page.tsx"),
    source("app/LinggouApp.tsx"),
    source("app/globals.css"),
    source("package.json"),
    source(".env.example"),
    source(".openai/hosting.json"),
  ]);

  assert.match(page, /LinggouApp/);
  assert.match(app, /创建智能体/);
  assert.match(app, /工作空间/);
  assert.match(app, /AnySearch/);
  assert.match(app, /本地向量/);
  assert.match(app, /ReactMarkdown/);
  assert.match(app, /历史对话/);
  assert.match(app, /CLI 命令执行/);
  assert.match(app, /删除这个智能体/);
  assert.match(css, /prefers-reduced-motion/);
  assert.match(css, /prefers-reduced-transparency/);
  assert.match(packageJson, /"name": "linggou-agent-platform"/);
  assert.match(packageJson, /"dev": "next dev"/);
  assert.match(packageJson, /@langchain\/langgraph/);
  assert.match(envExample, /DEEPSEEK_API_KEY=/);
  assert.match(envExample, /ANYSEARCH_API_KEY=/);
  assert.match(hosting, /"project_id": "appgprj_6a6c65ddd3fc81919b67a6ff659fe2d9"/);
});

test("wires LangGraph, model, search, skills, conversations, persistence, RAG, CLI, deletion and file APIs", async () => {
  const [deepseek, anysearch, database, embedding, chatRoute, agentRoute, conversationRoute, fileRoute, skillRoute, skills, agentRuntime, workspaceRuntime, cliPolicy, storage] =
    await Promise.all([
      source("lib/deepseek.ts"),
      source("lib/anysearch.ts"),
      source("lib/db.ts"),
      source("lib/embedding.ts"),
      source("app/api/agents/[id]/messages/route.ts"),
      source("app/api/agents/[id]/route.ts"),
      source("app/api/agents/[id]/conversations/route.ts"),
      source("app/api/agents/[id]/files/route.ts"),
      source("app/api/skills/route.ts"),
      source("lib/skills.ts"),
      source("lib/agent-runtime.ts"),
      source("lib/workspace-runtime.ts"),
      source("lib/cli-policy.ts"),
      source("lib/storage.ts"),
    ]);

  assert.match(deepseek, /deepseek-v4-flash/);
  assert.match(deepseek, /response_format/);
  assert.match(deepseek, /stream: true/);
  assert.match(anysearch, /\/v1\/search/);
  assert.match(anysearch, /general\.general/);
  assert.match(database, /DatabaseSync/);
  assert.match(database, /CREATE TABLE IF NOT EXISTS agents/);
  assert.match(database, /cli_enabled/);
  assert.match(database, /skill_ids_json/);
  assert.match(database, /CREATE TABLE IF NOT EXISTS messages/);
  assert.match(database, /CREATE TABLE IF NOT EXISTS conversations/);
  assert.match(database, /migrateLegacyMessages/);
  assert.match(database, /CREATE TABLE IF NOT EXISTS chunks/);
  assert.match(embedding, /cosineSimilarity/);
  assert.match(chatRoute, /streamAgentRuntime/);
  assert.match(chatRoute, /addMessage/);
  assert.match(chatRoute, /conversationId/);
  assert.match(agentRuntime, /new StateGraph/);
  assert.match(agentRuntime, /retrieveKnowledge/);
  assert.match(agentRuntime, /searchAnySearch/);
  assert.match(agentRuntime, /executeWorkspaceCommand/);
  assert.match(agentRuntime, /loadAgentSkillInstructions/);
  assert.match(agentRuntime, /writeFileSync/);
  assert.match(workspaceRuntime, /cwd: workspace/);
  assert.match(workspaceRuntime, /stdout/);
  assert.match(workspaceRuntime, /cancelWorkspaceCommand/);
  assert.match(workspaceRuntime, /beginAgentWorkspaceDeletion/);
  assert.match(cliPolicy, /evaluateCliCommand/);
  assert.match(cliPolicy, /approval/);
  assert.match(conversationRoute, /createConversation/);
  assert.match(conversationRoute, /listConversations/);
  assert.match(fileRoute, /extractDocumentText/);
  assert.match(fileRoute, /replaceChunks/);
  assert.match(agentRoute, /deleteAgentRecord/);
  assert.match(agentRoute, /stageAgentWorkspaceDeletion/);
  assert.match(skillRoute, /listSkillOptions/);
  assert.match(skills, /snapshotAgentSkills/);
  assert.match(skills, /compatible/);
  assert.match(storage, /purgeStagedAgentWorkspace/);

  await Promise.all([
    access(new URL("public/avatars/research.png", root)),
    access(new URL("public/avatars/writing.png", root)),
    access(new URL("public/avatars/travel.png", root)),
  ]);
});
