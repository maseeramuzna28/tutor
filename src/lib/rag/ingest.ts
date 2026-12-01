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
 * Split a long text string into overlapping chunks.
 * Tries to split on sentence boundaries (. ! ?) to avoid cutting mid-sentence.
 */
function splitIntoChunks(text: string): string[] {
  const cleanText = text
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')   // collapse 3+ blank lines
    .replace(/[ \t]{2,}/g, ' ')   // collapse multiple spaces
    .trim();

  if (cleanText.length <= CHUNK_SIZE) {
    return cleanText.length > 20 ? [cleanText] : [];
  }

  const chunks: string[] = [];
  let start = 0;

  while (start < cleanText.length) {
    let end = Math.min(start + CHUNK_SIZE, cleanText.length);

    // Try to find a good sentence break near the end boundary
    if (end < cleanText.length) {
      const window = cleanText.slice(Math.max(end - 100, start), end);
      const sentenceEnd = Math.max(
        window.lastIndexOf('. '),
        window.lastIndexOf('.\n'),
        window.lastIndexOf('! '),
        window.lastIndexOf('? '),
      );
      if (sentenceEnd > 0) {
        end = end - 100 + sentenceEnd + 2; // +2 to include the period+space
      }
    }

    const chunk = cleanText.slice(start, end).trim();
    if (chunk.length > 20) {
      chunks.push(chunk);
    }

    // Move forward with overlap
    start = end - CHUNK_OVERLAP;
    if (start <= 0 || start >= cleanText.length) break;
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

  let fullText = '';
  try {
    const uint8 = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
    const parser = new PDFParse({ data: uint8 });
    const result = await parser.getText();
    fullText = result.text || '';
  } catch (err) {
    throw new Error(`PDF parsing failed: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (fullText.trim().length < 50) {
    throw new Error('PDF appears to be empty or scanned (no extractable text). OCR not yet implemented.');
  }

  // Split the full text into chunks
  const textChunks = splitIntoChunks(fullText);

  const rawChunks: RawChunk[] = textChunks.map((content, index) => {
    // Try to detect module from chunk text if not explicitly set
    const detectedModule = options.moduleNumber ?? detectModuleNumber(content) ?? undefined;

    return {
      content,
      page_number: undefined, // pdf-parse doesn't give per-chunk page; acceptable for MVP
      module_number: detectedModule,
      chunk_index: index,
    };
  });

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
