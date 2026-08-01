import {
  addMessage,
  getAgent,
  getCliApproval,
  getConversation,
  listMessages,
  resolveCliApproval,
} from "@/lib/db";
import { streamAgentRuntime } from "@/lib/agent-runtime";
import { logEvent } from "@/lib/logger";

export const runtime = "nodejs";
export const maxDuration = 120;

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: Context) {
  const { id } = await context.params;
  if (!getAgent(id)) {
    return Response.json({ error: "智能体不存在" }, { status: 404 });
  }
  const conversationId = new URL(request.url).searchParams.get("conversationId");
  if (!conversationId || !getConversation(conversationId, id)) {
    return Response.json({ error: "对话不存在" }, { status: 404 });
  }
  return Response.json({ messages: listMessages(id, conversationId) });
}

export async function POST(request: Request, context: Context) {
  const { id } = await context.params;
  const agent = getAgent(id);
  if (!agent) {
    return Response.json({ error: "智能体不存在" }, { status: 404 });
  }
  const body = (await request.json()) as {
    content?: string;
    conversationId?: string;
    approvalId?: string;
    approved?: boolean;
  };
  const conversationId = body.conversationId?.trim();
  if (!conversationId || !getConversation(conversationId, id)) {
    return Response.json({ error: "对话不存在" }, { status: 404 });
  }

  const approval = body.approvalId ? getCliApproval(body.approvalId, id) : null;
  let content = body.content?.trim().slice(0, 8_000) || "";
  let isFirstTurn = false;
  if (body.approvalId) {
    if (!approval || approval.conversationId !== conversationId || approval.status !== "pending") {
      return Response.json({ error: "审批请求不存在、已处理或不属于当前对话" }, { status: 409 });
    }
    if (Date.now() - new Date(approval.createdAt).getTime() > 15 * 60_000) {
      resolveCliApproval(approval.id, id, "expired");
      return Response.json({ error: "审批请求已超过 15 分钟，请重新发起命令" }, { status: 409 });
    }
    if (typeof body.approved !== "boolean") {
      return Response.json({ error: "请明确批准或拒绝命令" }, { status: 400 });
    }
    content = approval.userInput;
    resolveCliApproval(approval.id, id, body.approved ? "approved" : "denied");
  } else {
    if (!content) {
      return Response.json({ error: "消息不能为空" }, { status: 400 });
    }
    isFirstTurn = listMessages(id, conversationId, 1).length === 0;
    addMessage(id, conversationId, "user", content);
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: Record<string, unknown>) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          // The client disconnected; request.signal will cancel active CLI work.
        }
      };
      try {
        for await (const event of streamAgentRuntime({
          agent,
          conversationId,
          userInput: content,
          isFirstTurn,
          approval: approval || undefined,
          approved: body.approved,
          signal: request.signal,
        })) {
          send(event);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : "对话失败";
        send({ type: "error", error: message });
        logEvent("error", "langgraph_run_failed", { agentId: id, message });
      } finally {
        try {
          controller.close();
        } catch {
          // Already closed by a disconnected client.
        }
      }
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Linggou-Runtime": "langgraph-js",
    },
  });
}
