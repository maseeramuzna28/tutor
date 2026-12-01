// Gemini Embedding API — server-side only
// Model: gemini-embedding-2 (MRL, 128–3072 dims)
// Task types: RETRIEVAL_DOCUMENT for chunks, RETRIEVAL_QUERY for questions
// Free-tier safe: sequential with exponential backoff + jitter on 429/5xx
// NEVER import this in client-side code.

import { GoogleGenAI } from '@google/genai';

const EMBEDDING_MODEL = process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-2';
const EMBEDDING_DIM = parseInt(process.env.GEMINI_EMBEDDING_DIM || '768', 10);

// Inter-request delay for free tier (ms). Adjust to stay under RPM limits.
// Free tier: ~1500 RPM for embedding → safe at 100ms base delay.
const BASE_DELAY_MS = 150;
const MAX_RETRIES = 4;

function getEmbeddingClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured. Cannot generate embeddings.');
  }
  return new GoogleGenAI({ apiKey });
}

function jitter(ms: number): number {
  // Add up to 30% random jitter to avoid thundering herd on retries
  return ms + Math.floor(Math.random() * ms * 0.3);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryable(err: unknown): boolean {
  if (err instanceof Error) {
    const msg = err.message.toLowerCase();
    // 429 rate limit or 5xx server errors
    if (msg.includes('429') || msg.includes('rate limit') || msg.includes('quota')) return true;
    if (msg.includes('500') || msg.includes('502') || msg.includes('503') || msg.includes('unavailable')) return true;
  }
  const status = typeof err === 'object' && err !== null && 'status' in err
    ? (err as { status: unknown }).status
    : undefined;
  if (typeof status === 'number' && (status === 429 || status >= 500)) return true;
  return false;
}

/**
 * Embed a single string with a given task type.
 *
 * taskType:
 *   'RETRIEVAL_DOCUMENT' — use when embedding a chunk to store in the vector DB
 *   'RETRIEVAL_QUERY'    — use when embedding a student's question for search
 *
 * Returns a GEMINI_EMBEDDING_DIM-dimensional float array.
 * Retries on 429 / 5xx with exponential backoff + jitter.
 */
export async function embedText(
  text: string,
  taskType: 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY' = 'RETRIEVAL_QUERY'
): Promise<number[]> {
  if (!text || text.trim().length === 0) {
    throw new Error('Cannot embed empty text.');
  }
  if (text.length > 10_000) {
    throw new Error('Text too long for embedding (max 10 000 chars). Chunk first.');
  }

  const ai = getEmbeddingClient();
  let lastErr: unknown;

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const response = await ai.models.embedContent({
        model: EMBEDDING_MODEL,
        contents: text.trim(),
        config: {
          taskType,
          outputDimensionality: EMBEDDING_DIM,
        },
      });

      const values = response.embeddings?.[0]?.values;
      if (!Array.isArray(values) || values.length !== EMBEDDING_DIM) {
        throw new Error(
          `Unexpected embedding dimension: got ${values?.length ?? 0}, expected ${EMBEDDING_DIM}.`
        );
      }
      return values;
    } catch (err) {
      lastErr = err;
      if (!isRetryable(err) || attempt === MAX_RETRIES) break;
      const delay = jitter(BASE_DELAY_MS * Math.pow(2, attempt - 1)); // 150, 300, 600, 1200ms
      console.warn(`[embed] Attempt ${attempt} failed (retryable). Waiting ${delay}ms…`);
      await sleep(delay);
    }
  }

  throw lastErr instanceof Error
    ? lastErr
    : new Error(`Embedding failed after ${MAX_RETRIES} attempts.`);
}

/**
 * Embed a batch of DOCUMENT chunks for ingestion.
 * Sequential to respect free-tier RPM. Idempotent-safe: returns embeddings in input order.
 * Progress callback receives (completedCount, totalCount) for resumability tracking.
 */
export async function embedBatch(
  texts: string[],
  options: {
    delayMs?: number;
    maxRetries?: number;
    onProgress?: (done: number, total: number) => void;
  } = {}
): Promise<number[][]> {
  const { delayMs = BASE_DELAY_MS, onProgress } = options;
  const results: number[][] = [];

  for (let i = 0; i < texts.length; i++) {
    const embedding = await embedText(texts[i], 'RETRIEVAL_DOCUMENT');
    results.push(embedding);
    onProgress?.(i + 1, texts.length);

    // Rate-limit pause between requests (skip after last)
    if (i < texts.length - 1) {
      await sleep(jitter(delayMs));
    }
  }

  return results;
}

// ----------------------------------------------------------------
// Query embedding cache (in-memory, process-scoped)
// Prevents re-embedding identical questions on rapid re-submissions.
// Cache is intentionally small — evict oldest when over limit.
// ----------------------------------------------------------------
const QUERY_CACHE_MAX = 100;
const queryCache = new Map<string, number[]>();

export async function embedQuery(question: string): Promise<number[]> {
  const normalized = question.trim().toLowerCase();
  const key = `${EMBEDDING_MODEL}:${EMBEDDING_DIM}:${normalized}`;
  if (queryCache.has(key)) {
    return queryCache.get(key)!;
  }
  const embedding = await embedText(question, 'RETRIEVAL_QUERY');
  if (queryCache.size >= QUERY_CACHE_MAX) {
    // Evict the first (oldest) entry
    const firstKey = queryCache.keys().next().value;
    if (firstKey !== undefined) queryCache.delete(firstKey);
  }
  queryCache.set(key, embedding);
  return embedding;
}

/** Exposed for testing / verification scripts */
export const EMBED_CONFIG = {
  model: EMBEDDING_MODEL,
  dimension: EMBEDDING_DIM,
} as const;
