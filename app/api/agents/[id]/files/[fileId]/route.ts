import { readFileSync, unlinkSync } from "node:fs";
import { deleteFileRecord, getFile } from "@/lib/db";
import { logEvent } from "@/lib/logger";

export const runtime = "nodejs";

type Context = { params: Promise<{ id: string; fileId: string }> };

export async function GET(request: Request, context: Context) {
  const { id, fileId } = await context.params;
  const record = getFile(fileId, id);
  if (!record) {
    return Response.json({ error: "文件不存在" }, { status: 404 });
  }
  const url = new URL(request.url);
  if (url.searchParams.get("download") === "1") {
    return new Response(readFileSync(record.diskPath), {
      headers: {
        "Content-Type": record.mimeType,
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(record.name)}`,
      },
    });
  }
  return Response.json({
    file: {
      id: record.id,
      name: record.name,
      area: record.area,
      mimeType: record.mimeType,
      size: record.size,
      updatedAt: record.updatedAt,
      preview: record.extractedText.slice(0, 30_000),
    },
  });
}

export async function DELETE(_: Request, context: Context) {
  const { id, fileId } = await context.params;
  const record = deleteFileRecord(fileId, id);
  if (!record) {
    return Response.json({ error: "文件不存在" }, { status: 404 });
  }
  try {
    unlinkSync(record.diskPath);
  } catch {
    // Metadata has already been removed; a missing file needs no recovery.
  }
  logEvent("info", "file_deleted", { agentId: id, fileId });
  return Response.json({ ok: true });
}
