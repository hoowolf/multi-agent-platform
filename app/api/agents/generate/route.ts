import { generateAgentDraft } from "@/lib/deepseek";
import { logEvent } from "@/lib/logger";
import type { CreateAnswers } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as CreateAnswers;
    if (!body.scenario || !body.task?.trim() || !body.tone || !body.userTitle) {
      return Response.json({ error: "请完成创建问卷" }, { status: 400 });
    }
    const draft = await generateAgentDraft({
      ...body,
      task: body.task.trim().slice(0, 500),
      userTitle: body.userTitle.trim().slice(0, 20),
      customTone: body.customTone?.trim().slice(0, 300),
      webEnabled: body.webEnabled === true,
      cliEnabled: body.cliEnabled === true,
      skillIds: Array.isArray(body.skillIds)
        ? body.skillIds.filter((item): item is string => typeof item === "string")
        : [],
    });
    logEvent("info", "agent_draft_generated", { mode: draft.mode });
    return Response.json({ draft });
  } catch (error) {
    const message = error instanceof Error ? error.message : "生成失败";
    logEvent("error", "agent_draft_failed", { message });
    return Response.json({ error: message }, { status: 502 });
  }
}
