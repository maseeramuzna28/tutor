import { GoogleGenAI } from '@google/genai';
import { parseGeminiJson, inferMarksFromQuestion } from '@/lib/ai/gemini';

export interface ExtractedPdfPage {
  pageNumber: number;
  text: string;
}

export interface ExtractedDocument {
  fileName: string;
  totalPages: number;
  pages: ExtractedPdfPage[];
  fullText: string;
  isScanned: boolean;
  isImage: boolean;
  mimeType: string;
}

export interface PdfCitation {
  document_name: string;
  page_number: number;
  subject_code: string;
  excerpt?: string;
}

export interface PdfAnalysisResult {
  subject: string;
  concept: string;
  root_cause: string;
  summary: string;
  spoken_answer: string;
  foundInPdf: boolean;
  steps: Array<{
    step: number;
    title: string;
    explanation: string;
    equation_or_code: string;
    page_reference?: string;
  }>;
  analogy: string;
  studyCards: Array<{
    prompt: string;
    solution: string;
    page_reference?: string;
  }>;
  quick_revision?: {
    keywords: string[];
    points: string[];
    mnemonic?: string;
  };
  citations: PdfCitation[];
  estimated_marks_distribution?: { section: string; marks: number }[];
  totalPages: number;
  pages: ExtractedPdfPage[];
  extracted_text: string;
  isScanned: boolean;
  fileName: string;
  isUploadedPdf: boolean;
}

const MAX_CONTEXT_CHARS = 120_000;

/**
 * Extract text page-by-page across the ENTIRE uploaded PDF/text/image.
 */
export async function extractDocumentContent(
  buffer: Buffer,
  fileName: string,
  mimeType: string
): Promise<ExtractedDocument> {
  const lower = fileName.toLowerCase();
  const isPdf = lower.endsWith('.pdf') || mimeType === 'application/pdf';
  const isImage = /\.(png|jpe?g|webp|gif)$/i.test(lower) || mimeType.startsWith('image/');
  const isText = /\.(txt|md|markdown)$/i.test(lower) || mimeType.startsWith('text/');

  if (isImage) {
    return {
      fileName,
      totalPages: 1,
      pages: [{ pageNumber: 1, text: '' }],
      fullText: '',
      isScanned: true,
      isImage: true,
      mimeType: mimeType || 'image/png',
    };
  }

  if (isText) {
    const text = buffer.toString('utf-8').trim();
    const pages = splitTextIntoPages(text, 2800);
    return {
      fileName,
      totalPages: pages.length,
      pages,
      fullText: text,
      isScanned: false,
      isImage: false,
      mimeType: mimeType || 'text/plain',
    };
  }

  if (!isPdf) {
    throw new Error('Supported formats: PDF (.pdf), images (.png, .jpg, .webp), and text (.txt, .md).');
  }

  // Extract all pages using pdf-parse v2
  let pages: ExtractedPdfPage[] = [];
  let fullText = '';
  let totalPages = 1;

  try {
    const { PDFParse } = await import('pdf-parse');
    const parser = new PDFParse({ data: buffer });
    const textResult = (await parser.getText()) as {
      pages?: Array<{ num?: number; text?: string }>;
      text?: string;
      total?: number;
    };
    await parser.destroy().catch(() => {});

    if (Array.isArray(textResult?.pages) && textResult.pages.length > 0) {
      pages = textResult.pages.map((p, idx) => ({
        pageNumber: typeof p.num === 'number' ? p.num : idx + 1,
        text: (p.text || '').trim(),
      }));
      totalPages = typeof textResult.total === 'number' ? textResult.total : pages.length;
      fullText = pages.map((p) => p.text).filter(Boolean).join('\n\n').trim();
    } else {
      fullText = String(textResult?.text || '').trim();
      totalPages = typeof textResult?.total === 'number' ? textResult.total : Math.max(1, Math.ceil(fullText.length / 2500));
      pages = splitTextIntoPages(fullText, 2500);
    }
  } catch (err) {
    console.warn('[PDF Extract] pdf-parse fallback:', err);
    const raw = buffer.toString('binary');
    const textMatches = raw.match(/\(([^()]{3,})\)T[jJ]/g) || [];
    fullText = textMatches
      .map((m) => m.slice(1, -2).replace(/\\([()\\])/g, '$1'))
      .join(' ')
      .trim();
    pages = splitTextIntoPages(fullText, 2500);
    totalPages = pages.length;
  }

  const avgCharsPerPage = totalPages > 0 ? fullText.length / totalPages : 0;
  const isScanned = fullText.length < 100 || avgCharsPerPage < 40;

  return {
    fileName,
    totalPages: Math.max(1, totalPages),
    pages: pages.length > 0 ? pages : [{ pageNumber: 1, text: fullText }],
    fullText,
    isScanned,
    isImage: false,
    mimeType: 'application/pdf',
  };
}

function splitTextIntoPages(text: string, charsPerPage: number): ExtractedPdfPage[] {
  if (!text) return [{ pageNumber: 1, text: '' }];
  const pages: ExtractedPdfPage[] = [];
  for (let i = 0; i < text.length; i += charsPerPage) {
    pages.push({
      pageNumber: pages.length + 1,
      text: text.slice(i, i + charsPerPage).trim(),
    });
  }
  return pages.length > 0 ? pages : [{ pageNumber: 1, text: '' }];
}

/**
 * Build context covering the ENTIRE PDF when <= MAX_CONTEXT_CHARS,
 * or full-document retrieval across all pages when larger than MAX_CONTEXT_CHARS.
 */
export function buildEntirePdfPromptContext(
  pages: ExtractedPdfPage[],
  question: string
): { contextText: string; includedAllPages: boolean; pagesIncluded: number[] } {
  const formattedPages = pages.map((p) => ({
    pageNumber: p.pageNumber,
    block: `=== [PAGE ${p.pageNumber}] ===\n${p.text || '[No extractable text on this page]'}`,
  }));

  const fullCombined = formattedPages.map((p) => p.block).join('\n\n');
  if (fullCombined.length <= MAX_CONTEXT_CHARS) {
    return {
      contextText: fullCombined,
      includedAllPages: true,
      pagesIncluded: pages.map((p) => p.pageNumber),
    };
  }

  // Large PDF (> 120k chars): score ALL pages against the question so every relevant page across the entire document is found
  const queryTerms = question
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2);

  const scored = formattedPages.map((p, idx) => {
    const lower = p.block.toLowerCase();
    let score = 0;
    for (const term of queryTerms) {
      if (lower.includes(term)) {
        // Count occurrences up to 8 so dense relevant pages rank highest
        const matches = lower.split(term).length - 1;
        score += Math.min(8, matches) * (term.length >= 5 ? 3 : 1.5);
      }
    }
    // Always keep intro pages (1-2) and evenly distributed anchor pages for full-document awareness
    const isAnchor = idx === 0 || idx === 1 || idx === formattedPages.length - 1 || idx % Math.max(1, Math.floor(formattedPages.length / 8)) === 0;
    return { ...p, score: score + (isAnchor ? 2 : 0) };
  });

  // Sort by relevance, pack up to MAX_CONTEXT_CHARS, then restore natural page order
  const selected: typeof scored = [];
  let charBudget = 0;
  for (const item of [...scored].sort((a, b) => b.score - a.score)) {
    if (charBudget + item.block.length + 4 > MAX_CONTEXT_CHARS) continue;
    selected.push(item);
    charBudget += item.block.length + 4;
  }

  selected.sort((a, b) => a.pageNumber - b.pageNumber);

  return {
    contextText: selected.map((s) => s.block).join('\n\n'),
    includedAllPages: false,
    pagesIncluded: selected.map((s) => s.pageNumber),
  };
}

/**
 * Analyze an uploaded document or answer any question strictly grounded in the uploaded PDF itself.
 */
export async function analyzePdfStrictly(params: {
  fileName: string;
  totalPages: number;
  pages: ExtractedPdfPage[];
  question?: string;
  marks?: 'auto' | 2 | 5 | 6 | 8 | 10;
  conversation?: Array<{ role: 'user' | 'assistant'; content: string }>;
  rawBuffer?: Buffer;
  isScanned?: boolean;
  isImage?: boolean;
  mimeType?: string;
}): Promise<PdfAnalysisResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }

  const {
    fileName,
    totalPages,
    pages,
    question = '',
    marks = 'auto',
    conversation = [],
    rawBuffer,
    isScanned = false,
    isImage = false,
    mimeType = 'application/pdf',
  } = params;

  const cleanDocName = fileName.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]/g, ' ');
  const hasSpecificQuestion = question.trim().length > 0;
  const goalQuestion = hasSpecificQuestion
    ? question.trim()
    : `Read the entire uploaded PDF "${fileName}" from Page 1 to Page ${totalPages} and provide a complete, structured academic guide covering all major topics, definitions, proofs/methods, and exam flashcards found inside this PDF.`;

  const { targetMarks } = inferMarksFromQuestion(goalQuestion, marks);
  const historyText = conversation
    .slice(-6)
    .map((t) => `${t.role === 'user' ? 'Student' : 'TUTO'}: ${t.content}`)
    .join('\n');

  const systemInstruction = `You are TUTO, a Senior Engineering Professor and Strict Document-Grounded Academic Tutor.

CRITICAL GROUNDING RULES (MUST FOLLOW WITHOUT EXCEPTION):
1. You MUST read through the ENTIRE uploaded document provided below (every single page from Page 1 to Page ${totalPages}) and base EVERY PART of your answer STRICTLY ON THE UPLOADED PDF CONTENT ITSELF.
2. Do NOT answer from generic prior knowledge or unrelated subjects if the PDF covers something specific. Every concept, definition, formula, algorithm, step, example, and flashcard MUST come directly from the uploaded PDF.
3. Cite exact page numbers from the uploaded PDF (e.g., "Page 3", "Page 12") inside step explanations, summary, and the "citations" array.
4. If the student asks a specific question:
   - Search EVERY page of the uploaded PDF to find the exact answer inside the document.
   - Answer using the exact definitions, terminology, notation, and examples written in this PDF.
   - If the requested topic or question is NOT covered anywhere in the uploaded PDF, set "foundInPdf": false, explicitly state: "This topic was not found in the uploaded PDF (${fileName}).", and briefly list what topics ARE actually covered in the PDF with page numbers.
   - Target answer depth for ${targetMarks} Marks when a question is asked.
5. If no specific question is asked (full PDF overview):
   - Synthesize the ENTIRE PDF across all ${totalPages} pages — do NOT stop after Page 1 or 2. Include sections from early, middle, and late pages.
6. Format all mathematics strictly with KaTeX-compatible LaTeX ($...$ or $$...$$). Never put raw English sentences inside "equation_or_code".

Return ONLY a valid JSON object matching this exact schema:
{
  "foundInPdf": true,
  "subject": "Exact subject/course name detected from the uploaded PDF",
  "concept": "Primary topic or specific concept from the PDF answering the question",
  "root_cause": "Prerequisite concept needed from the PDF or common pitfall noted in the PDF",
  "summary": "Clear, direct answer strictly grounded in the uploaded PDF with page references (e.g. Page 2, Page 7)",
  "spoken_answer": "Natural, professor-style spoken summary answering the student directly from the PDF",
  "steps": [
    {
      "step": 1,
      "title": "Step title (cite Page X)",
      "explanation": "Detailed explanation based strictly on the uploaded PDF content (cite Page X)",
      "equation_or_code": "Optional pure KaTeX formula ($$...$$) or code block directly from the PDF",
      "page_reference": "Page X"
    }
  ],
  "analogy": "Intuitive analogy grounded in the PDF's explanation",
  "studyCards": [
    {
      "prompt": "Question based directly on the PDF content",
      "solution": "Exact answer from the PDF (Page X)",
      "page_reference": "Page X"
    }
  ],
  "quick_revision": {
    "keywords": ["term1", "term2", "term3"],
    "points": ["Key PDF takeaway 1 (Page X)", "Key PDF takeaway 2 (Page Y)"],
    "mnemonic": "Memory aid for concepts in this PDF"
  },
  "citations": [
    {
      "document_name": "${fileName}",
      "page_number": 1,
      "subject_code": "Section or topic name from this page",
      "excerpt": "Short 10-20 word verbatim phrase from that page in the PDF"
    }
  ],
  "estimated_marks_distribution": [
    { "section": "Definition / Core Concept", "marks": 2 }
  ]
}`;

  const ai = new GoogleGenAI({ apiKey });
  const primaryModel = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const fallbackModel = process.env.GEMINI_FALLBACK_MODEL || 'gemini-2.5-flash';

  const { contextText, includedAllPages, pagesIncluded } = buildEntirePdfPromptContext(pages, goalQuestion);

  let contentsPayload: any;
  const useMultimodalRawPdf =
    Boolean(rawBuffer && rawBuffer.length > 0 && rawBuffer.length <= 18 * 1024 * 1024) &&
    (isImage || isScanned);

  if (useMultimodalRawPdf && rawBuffer) {
    contentsPayload = [
      {
        inlineData: {
          mimeType,
          data: rawBuffer.toString('base64'),
        },
      },
      `Uploaded Document: ${fileName} (${totalPages} total pages)\n${historyText ? `Recent Conversation:\n${historyText}\n\n` : ''}Student Request: ${goalQuestion}\n\nInspect EVERY page of the attached document and answer strictly based on what is inside this document.`,
    ];
  } else {
    contentsPayload = `Uploaded Document: ${fileName}
Total Pages in Document: ${totalPages}
Coverage Mode: ${includedAllPages ? `COMPLETE DOCUMENT (All ${totalPages} pages included in full)` : `Retrieved across all ${totalPages} pages (showing pages: ${pagesIncluded.join(', ')})`}
${historyText ? `\nRecent Conversation:\n${historyText}\n` : ''}
=== FULL EXTRACTED CONTENT OF UPLOADED PDF ===
${contextText}
=== END OF UPLOADED PDF ===

Student Request / Question: ${goalQuestion}

Remember: Answer STRICTLY based on the uploaded PDF text above, and cite exact [PAGE X] numbers.`;
  }

  let rawResponseText = '';
  let lastError: unknown = null;
  const modelsToTry = Array.from(new Set([primaryModel, fallbackModel, 'gemini-2.5-flash', 'gemini-2.5-flash-lite']));

  for (const modelName of modelsToTry) {
    try {
      const response = await ai.models.generateContent({
        model: modelName,
        contents: contentsPayload,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          temperature: 0.15,
          maxOutputTokens: hasSpecificQuestion && targetMarks <= 5 ? 2000 : 3500,
        },
      });
      if (response.text && response.text.trim().length > 0) {
        rawResponseText = response.text;
        break;
      }
    } catch (err) {
      lastError = err;
      console.warn(`[PDF Engine] Model ${modelName} error:`, (err as Error)?.message || err);
    }
  }

  if (!rawResponseText) {
    throw new Error(
      `Failed to analyze PDF with Gemini: ${(lastError as Error)?.message || 'No response received.'}`
    );
  }

  const parsed = parseGeminiJson<any>(rawResponseText);

  const steps = Array.isArray(parsed.steps)
    ? parsed.steps.map((s: any, idx: number) => ({
        step: Number(s.step) || idx + 1,
        title: String(s.title || `Step ${idx + 1}`),
        explanation: String(s.explanation || ''),
        equation_or_code: String(s.equation_or_code || ''),
        page_reference: s.page_reference ? String(s.page_reference) : undefined,
      }))
    : [];

  const citations: PdfCitation[] = Array.isArray(parsed.citations) && parsed.citations.length > 0
    ? parsed.citations.map((c: any) => ({
        document_name: String(c.document_name || fileName),
        page_number: Number(c.page_number) || 1,
        subject_code: String(c.subject_code || 'Uploaded PDF'),
        excerpt: c.excerpt ? String(c.excerpt) : undefined,
      }))
    : [{ document_name: fileName, page_number: 1, subject_code: `Uploaded PDF (${totalPages} pages)` }];

  const fullTextPreview = pages.map((p) => `[Page ${p.pageNumber}] ${p.text}`).join('\n\n').slice(0, 6000);

  return {
    subject: String(parsed.subject || cleanDocName),
    concept: String(parsed.concept || cleanDocName),
    root_cause: String(parsed.root_cause || 'Grounded directly in uploaded PDF'),
    summary: String(parsed.summary || ''),
    spoken_answer: String(parsed.spoken_answer || parsed.summary || ''),
    foundInPdf: parsed.foundInPdf !== false,
    steps,
    analogy: String(parsed.analogy || ''),
    studyCards: Array.isArray(parsed.studyCards) ? parsed.studyCards : [],
    quick_revision: parsed.quick_revision,
    citations,
    estimated_marks_distribution: Array.isArray(parsed.estimated_marks_distribution)
      ? parsed.estimated_marks_distribution
      : undefined,
    totalPages: Math.max(1, totalPages),
    pages,
    extracted_text: fullTextPreview,
    isScanned,
    fileName,
    isUploadedPdf: true,
  };
}
