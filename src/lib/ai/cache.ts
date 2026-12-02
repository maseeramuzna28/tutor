/**
 * Lightweight in-memory TTL LRU cache for repeated/identical exam questions.
 */
interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const MAX_ENTRIES = 250;
const DEFAULT_TTL_MS = 1000 * 60 * 30; // 30 minutes
const store = new Map<string, CacheEntry<any>>();

export function buildAnswerCacheKey(parts: {
  question: string;
  mode: string;
  marks?: number | string;
  subject_code?: string;
}): string {
  return [
    parts.mode.trim().toLowerCase(),
    String(parts.marks ?? 'auto').toLowerCase(),
    (parts.subject_code || 'general').trim().toUpperCase(),
    parts.question.trim().toLowerCase().replace(/\s+/g, ' '),
  ].join('::');
}

export function getCachedAnswer<T = any>(key: string): T | null {
  const entry = store.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    store.delete(key);
    return null;
  }
  // Refresh LRU order
  store.delete(key);
  store.set(key, entry);
  return entry.value as T;
}

export function setCachedAnswer<T = any>(key: string, value: T, ttlMs: number = DEFAULT_TTL_MS): void {
  if (store.size >= MAX_ENTRIES) {
    const oldestKey = store.keys().next().value;
    if (oldestKey) store.delete(oldestKey);
  }
  store.set(key, {
    value,
    expiresAt: Date.now() + ttlMs,
  });
}
