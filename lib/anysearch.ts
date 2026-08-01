import type { SearchSource } from "./types";

function candidateResults(payload: unknown): unknown[] {
  if (!payload || typeof payload !== "object") return [];
  const record = payload as Record<string, unknown>;
  if (Array.isArray(record.results)) return record.results;
  if (record.data && typeof record.data === "object") {
    const data = record.data as Record<string, unknown>;
    if (Array.isArray(data.results)) return data.results;
    if (Array.isArray(data.items)) return data.items;
  }
  if (Array.isArray(record.data)) return record.data;
  return [];
}

export async function searchAnySearch(query: string): Promise<SearchSource[]> {
  const base = (process.env.ANYSEARCH_BASE_URL || "https://api.anysearch.com").replace(
    /\/$/,
    "",
  );
  const key = process.env.ANYSEARCH_API_KEY?.trim();
  const response = await fetch(`${base}/v1/search`, {
    method: "POST",
    headers: {
      ...(key ? { Authorization: `Bearer ${key}` } : {}),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      query,
      tag: "general.general",
      max_results: 8,
    }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`AnySearch 请求失败（${response.status}）：${detail.slice(0, 220)}`);
  }
  const payload = (await response.json()) as unknown;
  return candidateResults(payload)
    .map((item) => {
      const row = (item || {}) as Record<string, unknown>;
      const url = String(row.url || row.link || row.source_url || "");
      return {
        title: String(row.title || row.name || url || "未命名来源"),
        url,
        snippet: String(
          row.snippet || row.content || row.description || row.text || "",
        ).slice(0, 1200),
      };
    })
    .filter((item) => /^https?:\/\//.test(item.url))
    .slice(0, 8);
}
