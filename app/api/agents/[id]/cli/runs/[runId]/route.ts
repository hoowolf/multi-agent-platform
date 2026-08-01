import { getAgent, getCliRun } from "@/lib/db";
import { cancelWorkspaceCommand } from "@/lib/workspace-runtime";

export const runtime = "nodejs";

type Context = { params: Promise<{ id: string; runId: string }> };

export async function DELETE(_: Request, context: Context) {
  const { id, runId } = await context.params;
  if (!getAgent(id)) return Response.json({ error: "智能体不存在" }, { status: 404 });
  const run = getCliRun(runId);
  if (!run || run.agentId !== id) {
    return Response.json({ error: "CLI 运行不存在" }, { status: 404 });
  }
  return cancelWorkspaceCommand(runId)
    ? Response.json({ cancelled: true })
    : Response.json({ error: "命令已经结束或尚未启动" }, { status: 409 });
}
