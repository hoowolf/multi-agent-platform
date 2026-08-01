const DIMENSIONS = 256;

function hashToken(token: string) {
  let hash = 2166136261;
  for (let index = 0; index < token.length; index += 1) {
    hash ^= token.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function tokens(text: string) {
  const normalized = text.toLowerCase().replace(/\s+/g, " ");
  const words = normalized.match(/[a-z0-9][a-z0-9._-]*/g) ?? [];
  const chinese = [...normalized].filter((char) => /[\u3400-\u9fff]/.test(char));
  const bigrams = chinese.slice(0, -1).map((char, index) => char + chinese[index + 1]);
  return [...words, ...chinese, ...bigrams];
}

export function embedText(text: string) {
  const vector = Array<number>(DIMENSIONS).fill(0);
  for (const token of tokens(text)) {
    const hash = hashToken(token);
    const index = hash % DIMENSIONS;
    vector[index] += hash & 1 ? 1 : -1;
  }
  const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  return norm ? vector.map((value) => value / norm) : vector;
}

export function cosineSimilarity(left: number[], right: number[]) {
  const length = Math.min(left.length, right.length);
  let score = 0;
  for (let index = 0; index < length; index += 1) {
    score += left[index] * right[index];
  }
  return score;
}

export function chunkText(text: string, size = 900, overlap = 120) {
  const clean = text.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (!clean) return [];
  const chunks: string[] = [];
  let cursor = 0;
  while (cursor < clean.length) {
    let end = Math.min(clean.length, cursor + size);
    if (end < clean.length) {
      const boundary = Math.max(
        clean.lastIndexOf("\n", end),
        clean.lastIndexOf("。", end),
        clean.lastIndexOf(". ", end),
      );
      if (boundary > cursor + size * 0.55) end = boundary + 1;
    }
    chunks.push(clean.slice(cursor, end).trim());
    if (end >= clean.length) break;
    cursor = Math.max(cursor + 1, end - overlap);
  }
  return chunks.filter(Boolean);
}
