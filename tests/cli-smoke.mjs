import assert from "node:assert/strict";

const base = process.env.LINGGOU_BASE_URL || "http://127.0.0.1:3111";

async function json(path, init) {
  const response = await fetch(`${base}${path}`, init);
  const payload = await response.json();
  assert.ok(response.ok, `${path}: ${payload.error || response.status}`);
  return payload;
}

async function ndjson(path, body) {
  const response = await fetch(`${base}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  assert.ok(response.ok, `${path}: ${response.status}`);
  const text = await response.text();
  return text
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

async function ndjsonAndCancel(path, body, agentId) {
  const response = await fetch(`${base}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  assert.ok(response.ok && response.body, `${path}: ${response.status}`);
  const events = [];
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let cancelled = false;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";
    for (const line of lines) {
      if (!line) continue;
      const event = JSON.parse(line);
      events.push(event);
      if (!cancelled && event.type === "cli" && event.status === "running") {
        cancelled = true;
        const result = await json(`/api/agents/${agentId}/cli/runs/${event.runId}`, {
          method: "DELETE",
        });
        assert.equal(result.cancelled, true);
      }
    }
  }
  return events;
}

const created = await json("/api/agents", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    name: "CLI 验收智能体",
    subtitle: "验证 LangGraph 工作空间运行时",
    avatar: "/avatars/research.png",
    color: "#3478f6",
    greeting: "开始验收。",
    systemPrompt: "你负责在独立工作空间执行明确要求的 CLI 任务。",
    tone: "简洁直接",
    customTone: "",
    userTitle: "用户",
    webEnabled: false,
    cliEnabled: true,
    skillIds: [],
    mode: "demo",
  }),
});
const agentId = created.agent.id;
const conversation = await json(`/api/agents/${agentId}/conversations`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ title: "CLI 验收" }),
});
const conversationId = conversation.conversation.id;

const auto = await ndjson(`/api/agents/${agentId}/messages`, {
  conversationId,
  content: "运行: pwd",
});
assert.ok(auto.some((event) => event.type === "cli" && event.status === "stdout"));
assert.ok(auto.some((event) => event.type === "cli" && event.status === "completed"));
assert.ok(auto.some((event) => event.type === "done"));

const pending = await ndjson(`/api/agents/${agentId}/messages`, {
  conversationId,
  content: "运行: Set-Content -Path approval.txt -Value approved",
});
const approval = pending.find((event) => event.type === "approval_required")?.approval;
assert.ok(approval?.id, "write command must request approval");
assert.equal(pending.some((event) => event.type === "done"), false);

const resumed = await ndjson(`/api/agents/${agentId}/messages`, {
  conversationId,
  approvalId: approval.id,
  approved: true,
});
assert.ok(resumed.some((event) => event.type === "cli" && event.status === "completed"));
assert.ok(resumed.some((event) => event.type === "done"));

const escaped = await ndjson(`/api/agents/${agentId}/messages`, {
  conversationId,
  content: "运行: Get-Content ..\\other\\secret.txt",
});
assert.ok(escaped.some((event) => event.type === "cli_policy" && event.status === "denied"));
assert.ok(escaped.some((event) => event.type === "done"));

const cancelPending = await ndjson(`/api/agents/${agentId}/messages`, {
  conversationId,
  content: "运行: Start-Sleep -Seconds 30",
});
const cancelApproval = cancelPending.find(
  (event) => event.type === "approval_required",
)?.approval;
assert.ok(cancelApproval?.id, "long-running command must request approval");
const cancelled = await ndjsonAndCancel(
  `/api/agents/${agentId}/messages`,
  { conversationId, approvalId: cancelApproval.id, approved: true },
  agentId,
);
assert.ok(cancelled.some((event) => event.type === "cli" && event.status === "cancelled"));
assert.ok(cancelled.some((event) => event.type === "done"));

const runs = await json(`/api/agents/${agentId}/cli/runs`);
assert.equal(runs.runs.length, 3);
assert.equal(runs.runs.filter((run) => run.status === "completed").length, 2);
assert.equal(runs.runs.filter((run) => run.status === "cancelled").length, 1);

console.log(
  JSON.stringify({
    agentId,
    autoEvents: auto.length,
    approvalEvents: pending.length + resumed.length,
    escapeDenied: true,
    cancellation: true,
    recordedRuns: runs.runs.length,
  }),
);
