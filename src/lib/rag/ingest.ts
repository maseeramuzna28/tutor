// PDF text extraction + chunking utilities — server-side only
// Uses pdf-parse (Node.js) for text extraction
// Splits text into semantically meaningful, overlapping chunks

import type { RawChunk } from '../types/rag';

// Chunking config
const CHUNK_SIZE = 800;        // characters per chunk (keeps well within 768-dim embedding limits)
const CHUNK_OVERLAP = 150;     // overlap between consecutive chunks

/**
 * Detect which module number a chunk of text belongs to.
 * Looks for patterns like "Module 1", "MODULE-2", "Unit 3", etc.
 * Returns null if no module marker is found.
 */
function detectModuleNumber(text: string): number | null {
  const match = text.match(/(?:module|unit|chapter)\s*[-:]?\s*([1-5])\b/i);
  if (match) {
    const n = parseInt(match[1], 10);
    if (n >= 1 && n <= 5) return n;
  }
  return null;
}

/**
 * Structure-aware chunking:
 * Preserves headings/subheadings with their definitions/explanations,
 * splits on paragraph/sentence boundaries, and maintains overlap.
 */
function splitIntoChunks(text: string): string[] {
  const cleanText = text
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

  if (cleanText.length <= CHUNK_SIZE) {
    return cleanText.length > 20 ? [cleanText] : [];
  }

  const chunks: string[] = [];
  let start = 0;
  let activeHeading = '';

  while (start < cleanText.length) {
    let end = Math.min(start + CHUNK_SIZE, cleanText.length);

    if (end < cleanText.length) {
      const window = cleanText.slice(Math.max(end - 160, start), end);
      const paraBreak = window.lastIndexOf('\n\n');
      const sentenceEnd = Math.max(
        window.lastIndexOf('. '),
        window.lastIndexOf('.\n'),
        window.lastIndexOf('! '),
        window.lastIndexOf('? ')
      );
      const splitOffset = paraBreak > 40 ? paraBreak + 2 : sentenceEnd > 0 ? sentenceEnd + 2 : -1;
      if (splitOffset > 0) {
        end = Math.max(end - 160, start) + splitOffset;
      }
    }

    let chunk = cleanText.slice(start, end).trim();
    // Track markdown/numbered/uppercase headings to keep context on subsequent split chunks
    const headingMatch = chunk.match(/^(?:#{1,4}\s+.+|(?:MODULE|UNIT|CHAPTER)\s+\d+[:.\s-].+|\d+(?:\.\d+)*\s+[A-Z][^\n]{3,60})$/m);
    if (headingMatch) {
      activeHeading = headingMatch[0].trim();
    } else if (activeHeading && !chunk.startsWith(activeHeading) && chunk.length + activeHeading.length + 2 <= CHUNK_SIZE + 120) {
      chunk = `${activeHeading}\n${chunk}`;
    }

    if (chunk.length > 20) {
      chunks.push(chunk);
    }

    const nextStart = end - CHUNK_OVERLAP;
    if (nextStart <= start || nextStart >= cleanText.length) break;
    start = nextStart;
  }

  return chunks;
}

/**
 * Extract text from a PDF buffer and return raw chunks with metadata.
 * Uses the new pdf-parse v2+ class-based API (PDFParse).
 *
 * NOTE: pdf-parse must be installed: npm install pdf-parse @types/pdf-parse
 * This function is called server-side only (in API routes / ingestion worker).
 */
export async function extractAndChunkPDF(
  buffer: Buffer,
  options: { moduleNumber?: number } = {}
): Promise<RawChunk[]> {
  // Dynamic import so it never bundles into client
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { PDFParse } = require('pdf-parse') as { PDFParse: new (opts: { data: Uint8Array }) => { getText: () => Promise<{ text: string; pages: { num: number; text: string }[] }> } };

  let pages: { num: number; text: string }[] = [];
  let fullText = '';
  try {
    const uint8 = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
    const parser = new PDFParse({ data: uint8 });
    const result = await parser.getText();
    pages = Array.isArray(result.pages) ? result.pages : [];
    fullText = result.text || '';
  } catch (err) {
    throw new Error(`PDF parsing failed: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (fullText.trim().length < 50) {
    throw new Error('PDF appears to be empty or scanned (no extractable text). Use multimodal Gemini Vision ingestion for scanned PDFs.');
  }

  const rawChunks: RawChunk[] = [];
  let chunkIndex = 0;

  if (pages.length > 0) {
    for (const p of pages) {
      const pageNum = typeof p.num === 'number' ? p.num : 1;
      const pageText = (p.text || '').trim();
      if (!pageText) continue;
      const pageChunks = splitIntoChunks(pageText);
      for (const content of pageChunks) {
        const detectedModule = options.moduleNumber ?? detectModuleNumber(content) ?? undefined;
        rawChunks.push({
          content,
          page_number: pageNum,
          module_number: detectedModule,
          chunk_index: chunkIndex++,
        });
      }
    }
  } else {
    const textChunks = splitIntoChunks(fullText);
    for (const content of textChunks) {
      const detectedModule = options.moduleNumber ?? detectModuleNumber(content) ?? undefined;
      rawChunks.push({
        content,
        page_number: 1,
        module_number: detectedModule,
        chunk_index: chunkIndex++,
      });
    }
  }

  return rawChunks;
}

/**
 * Estimate the page number of a chunk by its linear position within the document.
 * Used as a heuristic when pdf-parse doesn't provide per-chunk page data.
 */
export function estimatePageNumber(
  chunkIndex: number,
  totalChunks: number,
  totalPages: number
): number {
  if (totalChunks <= 0 || totalPages <= 0) return 1;
  return Math.max(1, Math.ceil((chunkIndex / totalChunks) * totalPages));
}
