// POST /api/pdf/analyze - Socratic Academic Document Analyzer & Doubts Solver
import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/errors';
import { GoogleGenAI } from '@google/genai';
import { retrieveContext, detectSubjectFromQuestion } from '@/lib/rag/retrieval';

// Safe PDF text extraction using pdf-parse with fallback
async function extractTextFromPdf(buffer: Buffer): Promise<{ text: string; totalPages: number }> {
  try {
    const { PDFParse } = await import('pdf-parse');
    const parser = new PDFParse({ data: buffer });
    const textResult = await parser.getText();
    const info = await parser.getInfo().catch(() => null);
    await parser.destroy().catch(() => {});

    const rawText = typeof textResult === 'string' ? textResult : (textResult as any)?.text || '';
    const text = String(rawText).trim();
    const pagesVal = (info as any)?.pages;
    const totalPages: number = typeof pagesVal === 'number' ? pagesVal : (text ? Math.max(1, Math.ceil(text.length / 2500)) : 1);
    return { text, totalPages };
  } catch (err) {
    console.warn('[PDF Extract] pdf-parse fallback:', err);
    // Fallback: extract plain ASCII text streams
    const raw = buffer.toString('binary');
    const textMatches = raw.match(/\(([^()]{3,})\)T[jJ]/g) || [];
    const text = textMatches
      .map((m) => m.slice(1, -2).replace(/\\([()\\])/g, '$1'))
      .join(' ')
      .trim();
    return { text, totalPages: 1 };
  }
}

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const userQuestion = (formData.get('question') as string | null)?.trim() || '';

    if (!file) {
      return apiError('No file uploaded. Please provide a valid document or image.', 400);
    }

    const fileName = file.name || 'document';
    const mimeType = file.type || '';
    const isPdf = fileName.toLowerCase().endsWith('.pdf') || mimeType === 'application/pdf';
    const isImage = /\.(png|jpe?g|webp|gif)$/i.test(fileName) || mimeType.startsWith('image/');
    const isText = /\.(txt|md|markdown)$/i.test(fileName) || mimeType.startsWith('text/');

    if (!isPdf && !isImage && !isText) {
      return apiError('Supported formats: PDF (.pdf), images (.png, .jpg, .webp), and text (.txt, .md).', 400);
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    let extractedText = '';
    let totalPages = 1;

    if (isPdf) {
      const pdfRes = await extractTextFromPdf(buffer);
      extractedText = pdfRes.text;
      totalPages = pdfRes.totalPages;
    } else if (isText) {
      extractedText = buffer.toString('utf-8');
      totalPages = Math.max(1, Math.ceil(extractedText.length / 2500));
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return apiError('GEMINI_API_KEY is not configured on the server.', 500);
    }

    const ai = new GoogleGenAI({ apiKey });
    const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

    // Build multimodal payload or text analysis prompt
    const cleanDocName = fileName.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]/g, ' ');
    const goalQuestion = userQuestion || `Analyze and explain the key academic concepts from ${cleanDocName}`;

    // Detect subject from doc name and available text
    const detected = detectSubjectFromQuestion(cleanDocName + ' ' + extractedText.slice(0, 500));
    const ragContext = await retrieveContext(goalQuestion, {
      branch: detected?.branch || 'CSE',
      subject_code: detected?.subject_code || 'BCS503',
      scheme: '2022',
    }).catch(() => null);

    const ragSnippet = ragContext?.chunks?.slice(0, 2).map((c) => c.content).join('\n---\n') || '';

    const systemInstruction = `You are TUTO, a Senior Engineering Professor and Live Academic Tutor.
Analyze the uploaded student study material / notes / question paper.
Decompose the material into clear pedagogical sections with:
1. Academic Subject & Topic classification.
2. Executive Socratic Summary explaining the core intuition.
3. Fundamental Concept Invariant and likely prerequisite gaps.
4. Step-by-step mathematical proof / derivation / algorithm outline. Format all math strictly with KaTeX-compatible LaTeX ($...$ or $$...$$).
5. An everyday intuitive analogy.
6. 3-4 High-Yield Flashcards (prompt & solution) for rapid exam revision.

Return ONLY a valid JSON object matching this schema:
{
  "subject": "e.g. BCS503 Theory of Computation",
  "concept": "Core concept name",
  "root_cause": "Prerequisite gap or common misconception",
  "summary": "Clear, concise 2-3 sentence overview of the document",
  "steps": [
    {
      "step": 1,
      "title": "Step title",
      "explanation": "Clear explanation",
      "equation_or_code": "Optional pure LaTeX formula ($$...$$) or code"
    }
  ],
  "analogy": "Everyday real-world intuitive analogy",
  "studyCards": [
    {
      "prompt": "Examination question prompt",
      "solution": "Crisp, precise answer with key terms"
    }
  ]
}`;

    let parsedResult: any = null;

    try {
      // If we have an image or scanned PDF without text, use multimodal inlineData
      if ((isImage || (isPdf && (!extractedText || extractedText.length < 50))) && buffer.length > 0) {
        const imageMime = isImage ? (mimeType || 'image/png') : 'application/pdf';
        const response = await ai.models.generateContent({
          model,
          contents: [
            {
              inlineData: {
                mimeType: imageMime,
                data: buffer.toString('base64'),
              },
            },
            `Document Name: ${fileName}\nStudent Question or Focus: ${goalQuestion}\n${ragSnippet ? `Verified VTU Curriculum Context:\n${ragSnippet}` : ''}`,
          ],
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            temperature: 0.2,
          },
        });
        parsedResult = JSON.parse(response.text || '{}');
      } else {
        // Standard text analysis
        const textSample = extractedText.slice(0, 7000);
        const response = await ai.models.generateContent({
          model,
          contents: `Document Name: ${fileName}\nTotal Pages: ${totalPages}\nStudent Question / Focus: ${goalQuestion}\nExtracted Content:\n${textSample}\n\n${ragSnippet ? `VTU Scheme Context:\n${ragSnippet}` : ''}`,
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            temperature: 0.2,
          },
        });
        parsedResult = JSON.parse(response.text || '{}');
      }
    } catch (genErr: any) {
      console.warn('[PDF Analyze] Gemini generation fallback:', genErr?.message || genErr);
    }

    const finalData = {
      subject: parsedResult?.subject || detected?.subject_code || 'Academic Studies',
      concept: parsedResult?.concept || cleanDocName,
      root_cause: parsedResult?.root_cause || 'Foundational conceptual clarity',
      summary: parsedResult?.summary || `Extracted key concepts from ${fileName} covering ${cleanDocName}.`,
      steps: Array.isArray(parsedResult?.steps) && parsedResult.steps.length > 0
        ? parsedResult.steps
        : [
            {
              step: 1,
              title: 'Overview & Definitions',
              explanation: `Core principles extracted from ${cleanDocName}.`,
              equation_or_code: '',
            },
          ],
      analogy: parsedResult?.analogy || 'Foundations act as the anchor for advanced multi-variable models.',
      studyCards: Array.isArray(parsedResult?.studyCards) && parsedResult.studyCards.length > 0
        ? parsedResult.studyCards
        : [
            {
              prompt: `What is the core takeaway of ${cleanDocName}?`,
              solution: `Key foundational principles identified in the uploaded material.`,
            },
          ],
      totalPages: Math.max(1, totalPages),
      extracted_text: extractedText.slice(0, 3000),
      fileName,
    };

    return apiSuccess(finalData);
  } catch (error: any) {
    console.error('PDF Analyze Error:', error);
    return apiError(error.message || 'Internal server error during document analysis.', 500);
  }
}
