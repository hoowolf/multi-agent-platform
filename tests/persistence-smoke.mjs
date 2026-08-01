import assert from "node:assert/strict";

const base = process.env.LINGGOU_TEST_URL || "http://localhost:3001";

async function json(path) {
  const response = await fetch(`${base}${path}`);
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || String(response.status));
  return payload;
}

const { agents } = await json("/api/agents");
const agent = agents.find((item) => item.name === "北斗验收助理");
assert.ok(agent, "restart must preserve the created agent");

const { conversations } = await json(`/api/agents/${agent.id}/conversations`);
assert.ok(conversations.length > 0);
const { messages } = await json(
  `/api/agents/${agent.id}/messages?conversationId=${conversations[0].id}`,
);
assert.ok(messages.some((message) => message.role === "assistant"));

const { files } = await json(`/api/agents/${agent.id}/files`);
assert.ok(files.some((file) => file.area === "knowledge"));
assert.ok(files.some((file) => file.area === "artifacts"));

console.log(
  JSON.stringify({
    ok: true,
    agentId: agent.id,
    persistedMessages: messages.length,
    persistedConversations: conversations.length,
    persistedFiles: files.length,
  }),
);
