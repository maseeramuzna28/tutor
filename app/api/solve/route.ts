// POST /api/solve - Root-Cause AI Tutor (upgraded with RAG grounding)
import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/errors';
import { solveAcademicDoubt } from '@/lib/ai/gemini';
import { isAiRateLimited } from '@/lib/rateLimit';
import { retrieveContext, rewriteFollowUpQuery } from '@/lib/rag/retrieval';
import { SolveRequest } from '@/lib/types/database';
import type { RAGSolveRequest } from '@/lib/types/rag';

export async function POST(req: NextRequest) {
  try {
    const contentLength = Number(req.headers.get('content-length') || 0);
    if (contentLength > 16_384) {
      return apiError('Request body is too large.', 413);
    }

    let body: RAGSolveRequest;
    try {
      body = await req.json();
    } catch {
      return apiError('Invalid JSON request body. Expected { question: string, style?: string, branch?: string, subject_code?: string }.', 400);
    }

    if (new TextEncoder().encode(JSON.stringify(body)).length > 16_384) {
      return apiError('Request body is too large.', 413);
    }

    if (!body || !body.question || typeof body.question !== 'string' || body.question.trim().length === 0) {
      return apiError('Question text is required.', 400);
    }

    if (body.question.length > 2000) {
      return apiError('Question is too long (maximum 2000 characters).', 400);
    }

    if (body.style && !['simpler', 'analogy', 'worked_example'].includes(body.style)) {
      return apiError("Invalid style. Must be 'simpler', 'analogy', or 'worked_example'.", 400);
    }

    // Validate branch if provided
    if (body.branch && !['CSE', 'CSE-AIML'].includes(body.branch)) {
      return apiError("Invalid branch. Must be 'CSE' or 'CSE-AIML'.", 400);
    }

    // Validate subject_code if provided
    const VALID_SUBJECT_CODES = ['BMATS101', 'BMATS201', 'BCS301', 'BCS405A', 'BCS304', 'BCS502', 'BCS503'];
    if (body.subject_code && !VALID_SUBJECT_CODES.includes(body.subject_code.toUpperCase())) {
      return apiError(`Invalid subject_code. Valid codes: ${VALID_SUBJECT_CODES.join(', ')}.`, 400);
    }

    // Validate marks if provided
    let marks: 'auto' | 2 | 5 | 8 | 10 | undefined = undefined;
    if (body.marks !== undefined) {
      const parsedMarks = body.marks === 'auto' ? 'auto' : Number(body.marks);
      if (parsedMarks !== 'auto' && ![2, 5, 8, 10].includes(parsedMarks as number)) {
        return apiError("Invalid marks. Must be 'auto', 2, 5, 8, or 10.", 400);
      }
      marks = parsedMarks as 'auto' | 2 | 5 | 8 | 10;
    }

    if (body.conversation !== undefined && (
      !Array.isArray(body.conversation) ||
      body.conversation.length > 6 ||
      body.conversation.some((turn) =>
        !turn ||
        (turn.role !== 'user' && turn.role !== 'assistant') ||
        typeof turn.content !== 'string' ||
        turn.content.trim().length === 0 ||
        turn.content.length > 2000
      )
    )) {
      return apiError('Conversation context is invalid.', 400);
    }

    if (!process.env.GEMINI_API_KEY) {
      return apiError('GEMINI_API_KEY is not configured in the server environment.', 503);
    }

    let rateLimited: boolean;
    try {
      rateLimited = await isAiRateLimited(req);
    } catch {
      return apiError('AI service is temporarily unavailable.', 503);
    }
    if (rateLimited) {
      const response = apiError('Too many tutoring requests. Please wait a minute and try again.', 429);
      response.headers.set('Retry-After', '60');
      return response;
    }

    // Retrieve RAG context if branch + subject_code provided
    let ragContext = null;
    if (body.branch && body.subject_code) {
      try {
        // Rewrite follow-up queries using conversation history for accurate retrieval
        const searchQuestion = await rewriteFollowUpQuery(
          body.question,
          body.conversation,
          process.env.GEMINI_API_KEY
        );

        ragContext = await retrieveContext(searchQuestion, {
          branch: body.branch,
          subject_code: body.subject_code.toUpperCase(),
          scheme: '2022',
          module_number: body.module_number,
        });
      } catch (ragErr) {
        // RAG failure is non-fatal — fall back to ungrounded answer
        console.warn('[RAG] Retrieval failed, falling back to base tutor:', ragErr);
      }
    }

    // Build the base SolveRequest (compatible with existing shape)
    const solveRequest: SolveRequest = {
      question: body.question,
      style: body.style,
      marks,
      conversation: body.conversation,
    };

    const response = await solveAcademicDoubt(solveRequest, { ragContext, marks });

    return apiSuccess({
      ...response,
      marks: response.target_marks || marks || 'auto',
      estimated_marks_distribution: response.estimated_marks_distribution,
      is_official_marking_scheme: response.is_official_marking_scheme ?? false,
      duration_ms: response.duration_ms,
      rag_subject_code: body.subject_code?.toUpperCase() ?? null,
      rag_branch: body.branch ?? null,
    }, 200);

  } catch (err: any) {
    const message = err instanceof Error ? err.message : 'Failed to solve academic doubt.';
    if (message === 'GEMINI_API_KEY is not configured in the server environment.') {
      return apiError(message, 503);
    }
    if (message.includes('rate limit or quota')) {
      return apiError(message, 429);
    }
    console.error('API /api/solve error:', message);
    return apiError(message, message.includes('timed out') ? 504 : 502);
  }
}
