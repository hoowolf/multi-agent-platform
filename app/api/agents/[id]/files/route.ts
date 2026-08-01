import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  addFile,
  getAgent,
  listFiles,
  replaceChunks,
  totalFileBytes,
} from "@/lib/db";
import {
  assertSupportedDocument,
  buildDocumentChunks,
  extractDocumentText,
} from "@/lib/documents";
import { logEvent } from "@/lib/logger";
import { ensureAgentWorkspace, safeFileName } from "@/lib/storage";

export const runtime = "nodejs";
export const maxDuration = 120;

const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MAX_WORKSPACE_BYTES = 200 * 1024 * 1024;
const MAX_KNOWLEDGE_FILES = 10;

type Context = { params: Promise<{ id: string }> };

function publicFile(record: ReturnType<typeof addFile>) {
  return {
    id: record.id,
    agentId: record.agentId,
    name: record.name,
    area: record.area,
    mimeType: record.mimeType,
    size: record.size,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export async function GET(_: Request, context: Context) {
  const { id } = await context.params;
  if (!getAgent(id)) {
    return Response.json({ error: "智能体不存在" }, { status: 404 });
  }
  return Response.json({
    files: listFiles(id).map(publicFile),
    usedBytes: totalFileBytes(id),
    limitBytes: MAX_WORKSPACE_BYTES,
  });
}

export async function POST(request: Request, context: Context) {
  try {
    const { id } = await context.params;
    if (!getAgent(id)) {
      return Response.json({ error: "智能体不存在" }, { status: 404 });
    }
    const form = await request.formData();
    const uploaded = form.get("file");
    if (!(uploaded instanceof File)) {
      return Response.json({ error: "请选择文件" }, { status: 400 });
    }
    const name = safeFileName(uploaded.name);
    assertSupportedDocument(name);
    if (uploaded.size > MAX_FILE_BYTES) {
      return Response.json({ error: "单个文件不能超过 20 MB" }, { status: 413 });
    }
    const currentFiles = listFiles(id);
    if (
      currentFiles.filter((file) => file.area === "knowledge").length >=
        MAX_KNOWLEDGE_FILES &&
      !currentFiles.some((file) => file.area === "knowledge" && file.name === name)
    ) {
      return Response.json({ error: "每个智能体最多 10 个知识文件" }, { status: 409 });
    }
    if (totalFileBytes(id) + uploaded.size > MAX_WORKSPACE_BYTES) {
      return Response.json({ error: "工作空间已达到 200 MB 上限" }, { status: 413 });
    }
    const buffer = Buffer.from(await uploaded.arrayBuffer());
    const text = await extractDocumentText(name, buffer);
    if (!text.trim()) {
      return Response.json(
        { error: "没有从文件中提取到可检索文字；扫描版 PDF 暂不支持 OCR" },
        { status: 422 },
      );
    }
    const workspace = ensureAgentWorkspace(id);
    const diskPath = path.join(workspace, "knowledge", name);
    mkdirSync(path.dirname(diskPath), { recursive: true });
    writeFileSync(diskPath, buffer);
    const record = addFile({
      agentId: id,
      name,
      area: "knowledge",
      mimeType: uploaded.type || "application/octet-stream",
      size: uploaded.size,
      diskPath,
      extractedText: text,
    });
    replaceChunks(id, record.id, buildDocumentChunks(text));
    logEvent("info", "knowledge_uploaded", {
      agentId: id,
      fileId: record.id,
      bytes: uploaded.size,
    });
    return Response.json({ file: publicFile(record) }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "文件处理失败";
    logEvent("error", "knowledge_upload_failed", { message });
    return Response.json({ error: message }, { status: 500 });
  }
}
