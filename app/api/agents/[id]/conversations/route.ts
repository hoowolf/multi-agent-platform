import {
  createConversation,
  getAgent,
  listConversations,
} from "@/lib/db";

export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

export async function GET(_: Request, context: Context) {
  const { id } = await context.params;
  if (!getAgent(id)) {
    return Response.json({ error: "智能体不存在" }, { status: 404 });
  }
  return Response.json({ conversations: listConversations(id) });
}

export async function POST(request: Request, context: Context) {
  const { id } = await context.params;
  if (!getAgent(id)) {
    return Response.json({ error: "智能体不存在" }, { status: 404 });
  }
  const body = (await request.json().catch(() => ({}))) as { title?: string };
  const conversation = createConversation(id, body.title || "新对话");
  return Response.json({ conversation }, { status: 201 });
}
