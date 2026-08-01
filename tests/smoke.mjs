import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const base = process.env.LINGGOU_TEST_URL || "http://localhost:3001";

async function json(path, init) {
  const response = await fetch(`${base}${path}`, init);
  const payload = await response.json();
  if (!response.ok) throw new Error(`${path}: ${payload.error || response.status}`);
  return payload;
}

const health = await json("/api/health");
assert.equal(health.model, "deepseek-v4-flash");
assert.match(health.dataDir, /\.smoke-data/);

const home = await fetch(base);
assert.equal(home.status, 200);
const html = await home.text();
assert.match(html, /<html[^>]*lang="zh-CN"/i);
assert.match(html, /灵构 · 智能体生成平台/);

const generated = await json("/api/agents/generate", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    scenario: "研究与分析",
    task: "根据本地资料生成可追溯的项目验收简报",
    userTitle: "你",
    tone: "专业清晰",
    customTone: "结论先行",
    webEnabled: false,
    cliEnabled: false,
    skillIds: [],
  }),
});
assert.ok(generated.draft.systemPrompt);

const created = await json("/api/agents", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(generated.draft),
});
const agentId = created.agent.id;
assert.ok(agentId);

const createdConversation = await json(`/api/agents/${agentId}/conversations`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ title: "北斗计划验收" }),
});
const conversationId = createdConversation.conversation.id;
assert.ok(conversationId);

const knowledgeBytes = await readFile(
  new URL("./fixtures/knowledge.md", import.meta.url),
);
const form = new FormData();
form.append(
  "file",
  new File([knowledgeBytes], "knowledge.md", { type: "text/markdown" }),
);
const uploaded = await json(`/api/agents/${agentId}/files`, {
  method: "POST",
  body: form,
});
assert.equal(uploaded.file.area, "knowledge");

const response = await fetch(`${base}/api/agents/${agentId}/messages`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    content: "请根据知识库生成一份北斗计划验收简报文档，不需要联网搜索。",
    conversationId,
  }),
});
assert.equal(response.status, 200);
const events = (await response.text())
  .trim()
  .split("\n")
  .map((line) => JSON.parse(line));
const done = events.find((event) => event.type === "done");
assert.ok(done?.message?.id);
assert.ok(done?.artifact?.id);

const files = await json(`/api/agents/${agentId}/files`);
assert.equal(files.files.length, 2);
assert.ok(files.usedBytes > 0);

const artifact = files.files.find((file) => file.area === "artifacts");
const preview = await json(`/api/agents/${agentId}/files/${artifact.id}`);
assert.ok(preview.file.preview.length > 20);

const messages = await json(
  `/api/agents/${agentId}/messages?conversationId=${conversationId}`,
);
assert.equal(messages.messages.length, 2);
assert.equal(messages.messages[0].role, "user");
assert.equal(messages.messages[1].role, "assistant");

const secondConversation = await json(`/api/agents/${agentId}/conversations`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ title: "待删除对话" }),
});
const conversationList = await json(`/api/agents/${agentId}/conversations`);
assert.equal(conversationList.conversations.length, 2);
await json(
  `/api/agents/${agentId}/conversations/${secondConversation.conversation.id}`,
  { method: "DELETE" },
);
const afterDelete = await json(`/api/agents/${agentId}/conversations`);
assert.equal(afterDelete.conversations.length, 1);

const updated = await json(`/api/agents/${agentId}`, {
  method: "PATCH",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    name: "北斗验收助理",
    tone: "简洁直接",
    customTone: "只保留可执行结论",
    webEnabled: false,
  }),
});
assert.equal(updated.agent.name, "北斗验收助理");
assert.equal(updated.agent.tone, "简洁直接");
assert.equal(updated.agent.cliEnabled, false);
assert.deepEqual(updated.agent.skillIds, []);

console.log(
  JSON.stringify({
    ok: true,
    agentId,
    knowledgeFile: uploaded.file.name,
    artifactFile: artifact.name,
    persistedMessages: messages.messages.length,
    conversationId,
  }),
);
