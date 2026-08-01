import assert from "node:assert/strict";

const base = process.env.LINGGOU_TEST_URL || "http://localhost:3002";

async function json(path, init) {
  const response = await fetch(`${base}${path}`, init);
  const payload = await response.json();
  if (!response.ok) throw new Error(`${path}: ${payload.error || response.status}`);
  return payload;
}

const health = await json("/api/health");
assert.equal(health.model, "deepseek-v4-flash");
assert.equal(health.deepseekConfigured, true, "DeepSeek key must be loaded");
assert.equal(health.anysearchConfigured, true, "AnySearch key must be loaded");

const generated = await json("/api/agents/generate", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    scenario: "研究与分析",
    task: "检索公开技术文档，给出简洁、可追溯的事实回答",
    userTitle: "你",
    tone: "专业清晰",
    customTone: "只回答有来源支持的事实",
    webEnabled: true,
    cliEnabled: false,
    skillIds: [],
  }),
});
assert.equal(generated.draft.mode, "live");

const created = await json("/api/agents", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(generated.draft),
});
const agentId = created.agent.id;

const createdConversation = await json(`/api/agents/${agentId}/conversations`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ title: "AnySearch 联调" }),
});
const conversationId = createdConversation.conversation.id;

const response = await fetch(`${base}/api/agents/${agentId}/messages`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    content:
      "请联网搜索 AnySearch 官方文档，确认 Search API 的请求地址，并用一句中文回答。必须使用最新公开信息，不要生成文件。",
    conversationId,
  }),
});
assert.equal(response.status, 200);
const raw = await response.text();
const events = raw
  .trim()
  .split("\n")
  .filter(Boolean)
  .map((line) => JSON.parse(line));
const toolDone = events.find(
  (event) => event.type === "tool" && event.status === "done",
);
const done = events.find((event) => event.type === "done");
const error = events.find((event) => event.type === "error");

assert.equal(error, undefined, error?.error);
assert.ok(toolDone, "DeepSeek should decide to invoke AnySearch");
assert.ok(toolDone.count > 0, "AnySearch should return at least one source");
assert.ok(done?.message?.content, "DeepSeek should stream a final answer");
assert.ok(done.sources.length > 0, "final message should persist sources");

console.log(
  JSON.stringify({
    ok: true,
    model: health.model,
    generatedMode: generated.draft.mode,
    searchSources: toolDone.count,
    answerCharacters: done.message.content.length,
    firstSourceHost: new URL(done.sources[0].url).host,
  }),
);
