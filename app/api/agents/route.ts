import { createAgent, listAgents } from "@/lib/db";
import { logEvent } from "@/lib/logger";
import type { AgentDraft } from "@/lib/types";

export const runtime = "nodejs";

export async function GET() {
  return Response.json({ agents: listAgents() });
}

export async function POST(request: Request) {
  try {
    const draft = (await request.json()) as AgentDraft;
    if (!draft.name || !draft.systemPrompt || !draft.greeting) {
      return Response.json({ error: "智能体配置不完整" }, { status: 400 });
    }
    draft.cliEnabled = draft.cliEnabled === true;
    draft.webEnabled = draft.webEnabled === true;
    draft.skillIds = Array.isArray(draft.skillIds)
      ? draft.skillIds.filter((item): item is string => typeof item === "string")
      : [];
    const agent = createAgent(draft);
    logEvent("info", "agent_created", { agentId: agent.id });
    return Response.json({ agent }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "创建失败";
    logEvent("error", "agent_create_failed", { message });
    return Response.json({ error: message }, { status: 500 });
  }
}
