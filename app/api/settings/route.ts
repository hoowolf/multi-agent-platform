import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
} from "node:fs";
import path from "node:path";
import { closeDatabase, listAgents } from "@/lib/db";
import { logEvent } from "@/lib/logger";
import { getDataRoot, setDataRoot } from "@/lib/storage";

export const runtime = "nodejs";

export async function GET() {
  return Response.json({
    dataDir: getDataRoot(),
    agents: listAgents().length,
    modelConfigured: Boolean(process.env.DEEPSEEK_API_KEY?.trim()),
    searchConfigured: Boolean(process.env.ANYSEARCH_API_KEY?.trim()),
  });
}

export async function PATCH(request: Request) {
  try {
    const body = (await request.json()) as { dataDir?: string };
    if (!body.dataDir || !path.isAbsolute(body.dataDir)) {
      return Response.json({ error: "请输入绝对目录路径" }, { status: 400 });
    }
    const current = getDataRoot();
    const target = path.resolve(body.dataDir);
    if (current.toLowerCase() === target.toLowerCase()) {
      return Response.json({ dataDir: current, moved: false });
    }
    if (existsSync(target) && readdirSync(target).length > 0) {
      return Response.json({ error: "目标目录必须为空" }, { status: 409 });
    }
    mkdirSync(path.dirname(target), { recursive: true });
    closeDatabase();
    try {
      renameSync(current, target);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EXDEV") throw error;
      cpSync(current, target, { recursive: true, errorOnExist: true });
      rmSync(current, { recursive: true });
    }
    setDataRoot(target);
    logEvent("info", "data_directory_moved", { from: current, to: target });
    return Response.json({ dataDir: target, moved: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "目录迁移失败";
    return Response.json({ error: message }, { status: 500 });
  }
}
