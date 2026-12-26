/**
 * Pure vector math utilities for semantic search & cosine similarity ranking.
 * Used server-side after generating embeddings with gemini-embedding-2.
 */

export function dotProduct(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < len; i++) {
    sum += a[i] * b[i];
  }
  return sum;
}

export function vectorNorm(v: number[]): number {
  let sumSq = 0;
  for (let i = 0; i < v.length; i++) {
    sumSq += v[i] * v[i];
  }
  return Math.sqrt(sumSq);
}

/**
 * Computes cosine similarity in [-1, 1]. Returns 0 for zero-length, empty,
 * or mismatched-dimension vectors to avoid NaN propagation.
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (!Array.isArray(a) || !Array.isArray(b)) return 0;
  if (a.length === 0 || b.length === 0 || a.length !== b.length) return 0;
  const normA = vectorNorm(a);
  const normB = vectorNorm(b);
  if (normA === 0 || normB === 0) return 0;
  const raw = dotProduct(a, b) / (normA * normB);
  if (!Number.isFinite(raw)) return 0;
  return Math.max(-1, Math.min(1, raw));
}

export interface ScoredCandidate<T> {
  item: T;
  score: number;
}

/**
 * Ranks candidate records against a query embedding vector in descending similarity order.
 */
export function rankBySimilarity<T>(
  queryEmbedding: number[],
  candidates: Array<{ item: T; embedding: number[] }>,
  options: { minScore?: number; limit?: number } = {}
): ScoredCandidate<T>[] {
  const minScore = options.minScore ?? -1;
  const limit = options.limit ?? 12;

  return candidates
    .map((candidate) => ({
      item: candidate.item,
      score: cosineSimilarity(queryEmbedding, candidate.embedding),
    }))
    .filter((entry) => entry.score >= minScore)
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(0, limit));
}

/**
 * Converts a cosine similarity score into a clean 0–100 integer display percentage.
 */
export function formatSimilarityPct(score: number): number {
  if (!Number.isFinite(score)) return 0;
  const clamped = Math.max(0, Math.min(1, score));
  return Math.round(clamped * 100);
}
