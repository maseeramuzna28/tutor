// POST /api/rush-hours/extract - Ingest & Decompose VTU Previous Year Question Papers
import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/errors';
import { GoogleGenAI } from '@google/genai';

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const subjectOverride = (formData.get('subject') as string | null)?.trim() || '';

    if (!file) {
      return apiError('No question paper file uploaded.', 400);
    }

    const fileName = file.name || 'pyq_paper';
    const mimeType = file.type || '';
    const isPdf = fileName.toLowerCase().endsWith('.pdf') || mimeType === 'application/pdf';
    const isImage = /\.(png|jpe?g|webp)$/i.test(fileName) || mimeType.startsWith('image/');
    const isText = /\.(txt|md)$/i.test(fileName) || mimeType.startsWith('text/');

    if (!isPdf && !isImage && !isText) {
      return apiError('Supported formats: PDF (.pdf), images (.png, .jpg), and text.', 400);
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    let extractedText = '';
    if (isPdf) {
      try {
        const { PDFParse } = await import('pdf-parse');
        const parser = new PDFParse({ data: buffer });
        const textResult = await parser.getText();
        await parser.destroy().catch(() => {});
        const rawText = typeof textResult === 'string' ? textResult : (textResult as any)?.text || '';
        extractedText = String(rawText).trim();
      } catch (e) {
        console.warn('PDFParse error in PYQ extract:', e);
      }
    } else if (isText) {
      extractedText = buffer.toString('utf-8');
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return apiError('GEMINI_API_KEY is not configured on the server.', 500);
    }

    const ai = new GoogleGenAI({ apiKey });
    const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

    const systemInstruction = `You are an expert VTU Engineering Examination Controller.
Your task is to parse an uploaded VTU Semester End Examination (SEE) Previous Year Question Paper.
Decompose the paper into its individual examination questions:
- Detect Subject Code & Name (e.g., BCS503 Theory of Computation, BCS502 Computer Networks, BCS501 Software Engineering).
- Detect Exam Year & Month (e.g., Dec 2023 / Jan 2024, July 2023).
- For each question:
  - Question Number (e.g., 1a, 1b, 2a, 3a)
  - Module Number (1 to 5 according to VTU scheme)
  - Target Marks (usually 2, 5, 6, 8, 10 marks)
  - Clean Question Text
  - Bloom's Taxonomy Level (L1 Recall, L2 Understand, L3 Apply, L4 Analyze)
  - Key Topics / Syllabus tags

Return ONLY a valid JSON object matching this schema:
{
  "subjectCode": "BCS503",
  "subjectName": "Theory of Computation",
  "examSession": "Dec 2023 / Jan 2024",
  "scheme": "2022 Scheme",
  "totalMarks": 100,
  "questions": [
    {
      "id": "q1a",
      "questionNumber": "1.a",
      "module": 1,
      "marks": 6,
      "questionText": "Define Deterministic Finite Automata (DFA). Explain with 5-tuples and state transition table.",
      "bloomsLevel": "L2",
      "frequencyCount": 3,
      "yearsAppeared": ["Dec 2023", "July 2022", "Jan 2021"]
    }
  ]
}`;

    let parsed: any = null;

    if (isImage || (isPdf && (!extractedText || extractedText.length < 50))) {
      const response = await ai.models.generateContent({
        model,
        contents: [
          {
            inlineData: {
              mimeType: isImage ? (mimeType || 'image/png') : 'application/pdf',
              data: buffer.toString('base64'),
            },
          },
          `Extract all VTU examination questions from this past paper. ${subjectOverride ? `Subject: ${subjectOverride}` : ''}`,
        ],
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          temperature: 0.15,
        },
      });
      parsed = JSON.parse(response.text || '{}');
    } else {
      const response = await ai.models.generateContent({
        model,
        contents: `Extract all VTU examination questions from this past paper text:\n${extractedText.slice(0, 7500)}\n\n${subjectOverride ? `Subject: ${subjectOverride}` : ''}`,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          temperature: 0.15,
        },
      });
      parsed = JSON.parse(response.text || '{}');
    }

    return apiSuccess(parsed);
  } catch (err: any) {
    console.error('PYQ extraction error:', err);
    return apiError(err.message || 'Failed to extract question paper.', 500);
  }
}
