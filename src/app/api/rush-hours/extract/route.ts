// POST /api/rush-hours/extract — Extract & persist VTU Past Question Papers into Supabase
import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/errors';
import { GoogleGenAI } from '@google/genai';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireRole } from '@/lib/auth';
import { parseGeminiJson } from '@/lib/ai/gemini';

function normalizeClusterKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 3 && !['explain', 'define', 'what', 'write', 'short', 'notes', 'marks', 'with', 'state', 'prove'].includes(w))
    .slice(0, 6)
    .sort()
    .join('_');
}

export async function POST(req: NextRequest) {
  const gate = await requireRole(req, 'faculty');
  if ('errorResponse' in gate) return gate.errorResponse;

  try {
    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const subjectOverride = (formData.get('subject') as string | null)?.trim() || '';
    const semesterOverride = Number(formData.get('semester')) || 5;
    const examYearOverride = (formData.get('exam_year') as string | null)?.trim() || '';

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

    const systemInstruction = `You are a VTU Examination Parser.
Extract EVERY examination question accurately from the uploaded question paper without inventing questions.
Return ONLY valid JSON:
{
  "subjectCode": "BCS503",
  "subjectName": "Theory of Computation",
  "examSession": "Dec 2023 / Jan 2024",
  "semester": 5,
  "questions": [
    {
      "questionNumber": "1.a",
      "module": 1,
      "marks": 6,
      "questionText": "Exact question text from paper"
    }
  ]
}`;

    const isScannedOrImage = isImage || (isPdf && extractedText.length < 60);
    const contents = isScannedOrImage
      ? [
          {
            inlineData: {
              mimeType: isImage ? (mimeType || 'image/png') : 'application/pdf',
              data: buffer.toString('base64'),
            },
          },
          `Extract all VTU questions from this exam paper. ${subjectOverride ? `Subject: ${subjectOverride}` : ''}`,
        ]
      : `Extract all VTU questions from this exam paper:\n${extractedText.slice(0, 60000)}\n\n${subjectOverride ? `Subject: ${subjectOverride}` : ''}`;

    const response = await ai.models.generateContent({
      model,
      contents,
      config: { systemInstruction, responseMimeType: 'application/json', temperature: 0.1 },
    });

    const parsed = parseGeminiJson<any>(response.text || '{}');
    const subjectCode = subjectOverride || parsed.subjectCode || 'BCS503';
    const examYear = examYearOverride || parsed.examSession || '2024';
    const semester = semesterOverride || Number(parsed.semester) || 5;

    const admin = createAdminClient();
    const { data: paperRow, error: paperErr } = await admin
      .from('pyq_papers')
      .insert({
        subject_code: subjectCode,
        semester,
        exam_year: examYear,
        scheme: '2022',
        title: fileName,
        uploaded_by: gate.auth.user.id,
      })
      .select()
      .single();

    if (paperErr) throw new Error(paperErr.message);

    const rowsToInsert = (Array.isArray(parsed.questions) ? parsed.questions : [])
      .filter((q: any) => q.questionText && String(q.questionText).trim().length > 5)
      .map((q: any) => ({
        paper_id: paperRow.id,
        subject_code: subjectCode,
        semester,
        module_number: Math.min(5, Math.max(1, Number(q.module) || 1)),
        marks: Number(q.marks) || 8,
        exam_year: examYear,
        question_text: String(q.questionText).trim(),
        cluster_key: normalizeClusterKey(String(q.questionText)),
      }));

    let insertedQuestions: any[] = [];
    if (rowsToInsert.length > 0) {
      const { data: inserted, error: qErr } = await admin
        .from('pyq_questions')
        .insert(rowsToInsert)
        .select();
      if (qErr) throw new Error(qErr.message);
      insertedQuestions = inserted || [];
    }

    return apiSuccess({
      paper: paperRow,
      importedCount: insertedQuestions.length,
      questions: insertedQuestions,
    }, 201);
  } catch (err: any) {
    console.error('PYQ extraction error:', err);
    return apiError(err.message || 'Failed to extract question paper.', 500);
  }
}
