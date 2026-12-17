import crypto from 'node:crypto';

const EMBEDDING_DIM = 64;

/**
 * Computes a deterministic 64-dimensional unit-normalized embedding vector
 * from normalized word unigrams & bigrams so retrieval works identically
 * in local, CI, and offline PostgreSQL environments without external API keys.
 */
export function computeDeterministicEmbedding(text: string): number[] {
  const vec = new Array<number>(EMBEDDING_DIM).fill(0);
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1);

  if (tokens.length === 0) {
    vec[0] = 1;
    return vec;
  }

  const features: string[] = [...tokens];
  for (let i = 0; i < tokens.length - 1; i++) {
    features.push(`${tokens[i]}_${tokens[i + 1]}`);
  }

  for (const feat of features) {
    const hash = crypto.createHash('sha256').update(feat).digest();
    const bucket = hash[0] % EMBEDDING_DIM;
    const sign = (hash[1] & 1) === 0 ? 1 : -1;
    vec[bucket] += sign * (1 + (hash[2] % 10) * 0.05);
  }

  const norm = Math.sqrt(vec.reduce((acc, v) => acc + v * v, 0)) || 1;
  return vec.map((v) => Number((v / norm).toFixed(6)));
}

export function chunkMarkdownText(text: string, maxChars = 700, overlap = 120): string[] {
  const cleaned = text.replace(/\r\n/g, '\n').trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxChars) return [cleaned];

  const chunks: string[] = [];
  let start = 0;
  while (start < cleaned.length) {
    let end = Math.min(start + maxChars, cleaned.length);
    if (end < cleaned.length) {
      const lastBreak = cleaned.lastIndexOf('\n', end);
      if (lastBreak > start + 200) {
        end = lastBreak;
      }
    }
    chunks.push(cleaned.slice(start, end).trim());
    if (end >= cleaned.length) break;
    start = Math.max(0, end - overlap);
  }
  return chunks.filter(Boolean);
}
