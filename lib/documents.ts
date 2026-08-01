import path from "node:path";
import { chunkText, embedText } from "./embedding";

const allowedExtensions = new Set([".pdf", ".docx", ".md", ".txt"]);

export function assertSupportedDocument(name: string) {
  const extension = path.extname(name).toLowerCase();
  if (!allowedExtensions.has(extension)) {
    throw new Error("仅支持 PDF、Word、Markdown 与 TXT 文件");
  }
  return extension;
}

export async function extractDocumentText(name: string, buffer: Buffer) {
  const extension = assertSupportedDocument(name);
  if (extension === ".md" || extension === ".txt") {
    return buffer.toString("utf8");
  }
  if (extension === ".docx") {
    const imported = await import("mammoth");
    const mammoth = imported.default ?? imported;
    const result = await mammoth.extractRawText({ buffer });
    return result.value;
  }
  const { PDFParse } = await import("pdf-parse");
  const parser = new PDFParse({ data: buffer });
  try {
    const result = await parser.getText();
    return result.text;
  } finally {
    await parser.destroy();
  }
}

export function buildDocumentChunks(text: string) {
  return chunkText(text).map((content) => ({
    content,
    embedding: embedText(content),
  }));
}
