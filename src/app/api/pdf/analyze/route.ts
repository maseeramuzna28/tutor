// POST /api/pdf/analyze - Full-PDF Socratic Document Analyzer & Strictly PDF-Grounded Q&A
import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/errors';
import {
  extractDocumentContent,
  analyzePdfStrictly,
  type ExtractedPdfPage,
} from '@/lib/rag/pdfDocumentEngine';

export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get('content-type') || '';

    // Mode A: JSON follow-up question against already-extracted PDF pages
    if (contentType.includes('application/json')) {
      const body = await req.json();
      const fileName = typeof body?.fileName === 'string' ? body.fileName.trim() : '';
      const pages = Array.isArray(body?.pages) ? (body.pages as ExtractedPdfPage[]) : [];
      const totalPages = typeof body?.totalPages === 'number' ? body.totalPages : pages.length;
      const userQuestion = typeof body?.question === 'string' ? body.question.trim() : '';
      const marks = body?.marks ?? 'auto';
      const conversation = Array.isArray(body?.conversation) ? body.conversation : [];

      if (!fileName || pages.length === 0) {
        return apiError('Missing uploaded PDF context. Please re-upload the PDF.', 400);
      }

      const result = await analyzePdfStrictly({
        fileName,
        totalPages: Math.max(1, totalPages),
        pages,
        question: userQuestion,
        marks,
        conversation,
      });

      return apiSuccess(result);
    }

    // Mode B: Multipart file upload (PDF, image, or text)
    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const userQuestion = (formData.get('question') as string | null)?.trim() || '';
    const marksRaw = (formData.get('marks') as string | null)?.trim() || 'auto';
    const marks =
      marksRaw === '2' || marksRaw === '5' || marksRaw === '6' || marksRaw === '8' || marksRaw === '10'
        ? (Number(marksRaw) as 2 | 5 | 6 | 8 | 10)
        : 'auto';

    let conversation: Array<{ role: 'user' | 'assistant'; content: string }> = [];
    const convRaw = formData.get('conversation') as string | null;
    if (convRaw) {
      try {
        const parsed = JSON.parse(convRaw);
        if (Array.isArray(parsed)) conversation = parsed;
      } catch {
        // ignore invalid conversation JSON
      }
    }

    if (!file) {
      return apiError('No file uploaded. Please provide a valid document or image.', 400);
    }

    const fileName = file.name || 'document';
    const mimeType = file.type || '';
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const extracted = await extractDocumentContent(buffer, fileName, mimeType);

    const result = await analyzePdfStrictly({
      fileName: extracted.fileName,
      totalPages: extracted.totalPages,
      pages: extracted.pages,
      question: userQuestion,
      marks,
      conversation,
      rawBuffer: buffer,
      isScanned: extracted.isScanned,
      isImage: extracted.isImage,
      mimeType: extracted.mimeType,
    });

    return apiSuccess(result);
  } catch (error: any) {
    console.error('PDF Analyze Error:', error);
    const status = error?.message?.includes('Supported formats') ? 400 : 500;
    return apiError(error.message || 'Internal server error during document analysis.', status);
  }
}
