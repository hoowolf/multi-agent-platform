import { getAgent, listCliRuns } from "@/lib/db";

export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

export async function GET(_: Request, context: Context) {
  const { id } = await context.params;
  if (!getAgent(id)) return Response.json({ error: "智能体不存在" }, { status: 404 });
  return Response.json({ runs: listCliRuns(id) });
}
