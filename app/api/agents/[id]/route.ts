import { deleteAgentRecord, getAgent, updateAgent } from "@/lib/db";
import { logEvent } from "@/lib/logger";
import {
  purgeStagedAgentWorkspace,
  restoreStagedAgentWorkspace,
  stageAgentWorkspaceDeletion,
  type StagedAgentWorkspace,
} from "@/lib/storage";
import {
  beginAgentWorkspaceDeletion,
  finishAgentWorkspaceDeletion,
} from "@/lib/workspace-runtime";
import type { AgentRecord } from "@/lib/types";

export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

export async function GET(_: Request, context: Context) {
  const { id } = await context.params;
  const agent = getAgent(id);
  return agent
    ? Response.json({ agent })
    : Response.json({ error: "智能体不存在" }, { status: 404 });
}

export async function PATCH(request: Request, context: Context) {
  try {
    const { id } = await context.params;
    const body = (await request.json()) as Partial<AgentRecord>;
    const current = getAgent(id);
    if (!current) {
      return Response.json({ error: "智能体不存在" }, { status: 404 });
    }
    const customTone = String(body.customTone ?? current.customTone).slice(0, 300);
    const tone = String(body.tone ?? current.tone).slice(0, 30);
    const name = String(body.name ?? current.name).trim().slice(0, 20);
    const systemPrompt = [
      current.systemPrompt.replace(/\n表达偏好：[\s\S]*$/, ""),
      `表达偏好：${tone}${customTone ? `；${customTone}` : ""}`,
    ].join("\n");
    const agent = updateAgent(id, {
      name,
      avatar: String(body.avatar ?? current.avatar),
      tone,
      customTone,
      webEnabled:
        typeof body.webEnabled === "boolean" ? body.webEnabled : current.webEnabled,
      cliEnabled:
        typeof body.cliEnabled === "boolean" ? body.cliEnabled : current.cliEnabled,
      skillIds: Array.isArray(body.skillIds)
        ? body.skillIds.filter((item): item is string => typeof item === "string")
        : current.skillIds,
      systemPrompt,
    });
    logEvent("info", "agent_updated", { agentId: id });
    return Response.json({ agent });
  } catch (error) {
    const message = error instanceof Error ? error.message : "保存失败";
    return Response.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(request: Request, context: Context) {
  const { id } = await context.params;
  const current = getAgent(id);
  if (!current) return Response.json({ error: "智能体不存在" }, { status: 404 });
  const body = (await request.json().catch(() => ({}))) as { confirmation?: string };
  if (body.confirmation !== current.name) {
    return Response.json({ error: "请输入智能体名称以确认永久删除" }, { status: 400 });
  }

  let staged: StagedAgentWorkspace | null = null;
  let recordDeleted = false;
  try {
    await beginAgentWorkspaceDeletion(id);
    staged = stageAgentWorkspaceDeletion(id);
    deleteAgentRecord(id);
    recordDeleted = true;
    purgeStagedAgentWorkspace(staged);
    logEvent("info", "agent_deleted", { agentId: id, sandboxDeleted: true });
    return Response.json({ deleted: true, agentId: id });
  } catch (error) {
    if (!recordDeleted) restoreStagedAgentWorkspace(staged);
    const message = error instanceof Error ? error.message : "删除失败";
    logEvent("error", "agent_delete_failed", { agentId: id, message });
    return Response.json({ error: message }, { status: 500 });
  } finally {
    finishAgentWorkspaceDeletion(id);
  }
}
