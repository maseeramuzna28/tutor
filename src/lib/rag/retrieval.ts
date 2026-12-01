// RAG Retrieval — server-side only
// Embeds the student question with RETRIEVAL_QUERY task type, calls match_chunks RPC
// Uses cached query embeddings to minimise Gemini API calls on free tier.

import { GoogleGenAI } from '@google/genai';
import { createAdminClient } from '../supabase/admin';
import { embedQuery } from '../ai/embed';
import type { RetrievedChunk, RAGContext, VTUBranch } from '../types/rag';

const RETRIEVAL_CANDIDATES_COUNT = 8; // retrieve top 8 candidate chunks
const MAX_PROMPT_CHUNKS = 5;          // prune to top 4-5 best chunks for prompt context
const MIN_SIMILARITY = 0.35;          // relevance threshold

export interface RetrievalOptions {
  branch: VTUBranch;
  subject_code: string;
  scheme?: string;
  module_number?: number;
  match_count?: number;
  min_similarity?: number;
}

/**
 * Heuristically detect VTU subject and branch from question keywords.
 * Enables automatic RAG retrieval without requiring manual dropdown selection.
 */
export function detectSubjectFromQuestion(question: string): { branch: VTUBranch; subject_code: string } | null {
  const q = question.toLowerCase();

  // TOC (BCS503)
  if (/\b(dfa|nfa|automata|automaton|regular expression|regex|thompson|chomsky|cnf|gnf|pumping lemma|turing machine|cfg|context[\s-]free|halting problem|kleene|myhill|nerode|decidability|undecidable|transition diagram|transition table|epsilon|empty string|pushdown)\b/i.test(q) ||
      /\\xrightarrow\{[^}]*\\epsilon|\bstart state\b|\bfinal state\b/i.test(q)) {
    return { branch: 'CSE', subject_code: 'BCS503' };
  }

  // CN (BCS502)
  if (/\b(osi|osi model|tcp|udp|ip address|ipv4|ipv6|routing|router|switch|sliding window|congestion|go-back-n|selective repeat|framing|csma|csma\/cd|dns|dhcp|subnet|subnetting|transport layer|data link layer|network layer|arp|icmp)\b/i.test(q)) {
    return { branch: 'CSE', subject_code: 'BCS502' };
  }

  // DSA (BCS304)
  if (/\b(stack|queue|linked list|binary tree|binary search tree|bst|avl|avl tree|heap|max-heap|min-heap|graph traversal|bfs|dfs|hashing|hash table|postfix|infix|prefix|dijkstra|prim|kruskal)\b/i.test(q)) {
    return { branch: 'CSE', subject_code: 'BCS304' };
  }

  // M1 (BMATS101)
  if (/\b(taylor|maclaurin|rank of matrix|echelon|row reduction|eigenvalue|eigenvector|cayley-hamilton|partial differentiation|jacobian|radius of curvature|polar curve)\b/i.test(q)) {
    return { branch: 'CSE', subject_code: 'BMATS101' };
  }

  // M2 (BMATS201)
  if (/\b(laplace|laplace transform|inverse laplace|heaviside|unit step|dirac delta|beta function|gamma function|ordinary differential|first order ode)\b/i.test(q)) {
    return { branch: 'CSE', subject_code: 'BMATS201' };
  }

  // M3 (BCS301)
  if (/\b(fourier series|euler's formula|half range|harmonic analysis|z-transform|z transform|inverse z-transform|poisson distribution|binomial distribution|normal distribution)\b/i.test(q)) {
    return { branch: 'CSE', subject_code: 'BCS301' };
  }

  // DMS (BCS405A)
  if (/\b(tautology|predicate|quantifier|mathematical induction|pigeonhole|recurrence relation|generating function|lattice|poset|boolean algebra|hasse diagram)\b/i.test(q)) {
    return { branch: 'CSE', subject_code: 'BCS405A' };
  }

  return null;
}

/**
 * Rewrite follow-up questions (e.g. "can you explain with an example?", "how to solve question 2?")
 * into standalone search queries using conversation context.
 * Uses a fast call; falls back to original question on any timeout or failure.
 */
export async function rewriteFollowUpQuery(
  question: string,
  conversation: { role: 'user' | 'assistant'; content: string }[] = [],
  apiKey?: string
): Promise<string> {
  const trimmed = question.trim();
  if (!conversation || conversation.length === 0 || !apiKey) {
    return trimmed;
  }

  // Check if question is likely a follow-up (pronouns, demonstratives, question starters, or marks reformulation)
  const isFollowUpPattern =
    /\b(?:its|it|this|that|these|those|their|them|same|previous|above|the latter|the former)\b/i.test(trimmed) ||
    /^(?:and|so|what about|how about|explain that|give an example|why|can you|what is the time complexity|solve this|show steps|prove it|continue|now give|give me|convert to|format for)\b/i.test(trimmed) ||
    /\b(?:2|5|8|10)\s*marks?\b/i.test(trimmed) ||
    trimmed.length < 35;

  if (!isFollowUpPattern) {
    return trimmed;
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const model = process.env.GEMINI_FALLBACK_MODEL || process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
    const recentTurns = conversation.slice(-4).map((t) => `${t.role}: ${t.content}`).join('\n');
    
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2500);

    const response = await ai.models.generateContent({
      model,
      contents: `Given the conversation history, rewrite the user's latest follow-up question into a single self-contained academic search query that captures all necessary topic and subject details. Output ONLY the rewritten search query, with no quotes or preamble.\n\nConversation:\n${recentTurns}\n\nUser follow-up: ${trimmed}\n\nStandalone query:`,
      config: {
        maxOutputTokens: 60,
        temperature: 0,
        abortSignal: controller.signal,
      },
    });
    clearTimeout(timeout);

    const rewritten = response.text?.trim();
    if (rewritten && rewritten.length > 5 && rewritten.length < 300) {
      return rewritten;
    }
  } catch {
    // Non-fatal: cleanly fallback to original question
  }

  return trimmed;
}

/**
 * Retrieve the most relevant chunks for a student question.
 * Retrieves top candidate chunks (e.g. 8), then prunes to best 4-5 for prompt context.
 * Never exposes raw embeddings to the client.
 */
export async function retrieveContext(
  question: string,
  options: RetrievalOptions
): Promise<RAGContext | null> {
  const {
    branch,
    subject_code,
    scheme = '2022',
    module_number,
    match_count = RETRIEVAL_CANDIDATES_COUNT,
    min_similarity = MIN_SIMILARITY,
  } = options;

  // Infer module number from question text if not explicitly supplied (e.g. "Module 2 question")
  let targetModuleNumber = module_number;
  if (targetModuleNumber == null) {
    const modMatch = question.match(/\b(?:module|mod)[\s-]*([1-5])\b/i);
    if (modMatch) {
      targetModuleNumber = parseInt(modMatch[1], 10);
    }
  }

  // Check if Supabase is configured
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    console.warn('[RAG] Supabase not configured — skipping retrieval.');
    return null;
  }

  // 1. Embed the question using RETRIEVAL_QUERY task type (cached)
  let queryEmbedding: number[];
  try {
    queryEmbedding = await embedQuery(question);
  } catch (err) {
    console.error('[RAG] Embedding failed:', err);
    return null;
  }

  // 2. Call match_chunks RPC via service-role client
  const admin = createAdminClient();

  const { data, error } = await admin.rpc('match_chunks', {
    p_query_embedding: queryEmbedding,
    p_subject_code: subject_code,
    p_scheme: scheme,
    p_module_number: targetModuleNumber ?? null,
    p_match_count: match_count,
    p_min_similarity: min_similarity,
  });

  if (error) {
    console.error('[RAG] match_chunks RPC error:', error.message);
    return null;
  }

  // 3. Map and prune to best 4-5 chunks for lean, high-relevance prompt context
  const allRetrieved: RetrievedChunk[] = (data || []).map((row: any) => ({
    id: row.id,
    document_id: row.document_id,
    subject_code: row.subject_code,
    content: row.content,
    page_number: row.page_number ?? undefined,
    module_number: row.module_number ?? undefined,
    doc_type: row.doc_type,
    original_name: row.original_name,
    similarity: Number(row.similarity),
  }));

  // Sort descending by similarity and take top 5
  const topChunks = allRetrieved
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, MAX_PROMPT_CHUNKS);

  return {
    chunks: topChunks,
    subject_code,
    branch,
    retrieved_at: new Date().toISOString(),
  };
}

/**
 * Format retrieved chunks into a Gemini-ready context block.
 * Each chunk is numbered and attributed with source + page.
 */
export function formatContextForPrompt(ctx: RAGContext): string {
  if (!ctx.chunks.length) return '';

  const lines: string[] = [
    `[VTU 2022 Study Material — Subject: ${ctx.subject_code}, Branch: ${ctx.branch}]`,
    '',
  ];

  ctx.chunks.forEach((chunk, i) => {
    const source = chunk.original_name ?? 'unknown';
    const page = chunk.page_number != null ? `, page ${chunk.page_number}` : '';
    const mod = chunk.module_number != null ? `, module ${chunk.module_number}` : '';
    lines.push(`--- Excerpt ${i + 1} (source: ${source}${page}${mod}) ---`);
    lines.push(chunk.content.trim());
    lines.push('');
  });

  return lines.join('\n');
}

/**
 * Build citation objects from retrieved chunks for the API response.
 */
export function buildCitations(ctx: RAGContext) {
  return ctx.chunks.map((chunk) => ({
    document_name: chunk.original_name,
    page_number: chunk.page_number,
    subject_code: chunk.subject_code,
    similarity: Math.round(chunk.similarity * 100) / 100,
  }));
}
