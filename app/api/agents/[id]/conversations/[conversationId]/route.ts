import {
  deleteConversation,
  getAgent,
  getConversation,
} from "@/lib/db";

export const runtime = "nodejs";

type Context = {
  params: Promise<{ id: string; conversationId: string }>;
};

export async function GET(_: Request, context: Context) {
  const { id, conversationId } = await context.params;
  if (!getAgent(id)) {
    return Response.json({ error: "智能体不存在" }, { status: 404 });
  }
  const conversation = getConversation(conversationId, id);
  if (!conversation) {
    return Response.json({ error: "对话不存在" }, { status: 404 });
  }
  return Response.json({ conversation });
}

export async function DELETE(_: Request, context: Context) {
  const { id, conversationId } = await context.params;
  if (!getAgent(id)) {
    return Response.json({ error: "智能体不存在" }, { status: 404 });
  }
  const conversation = deleteConversation(conversationId, id);
  if (!conversation) {
    return Response.json({ error: "对话不存在" }, { status: 404 });
  }
  return Response.json({ conversation });
}
