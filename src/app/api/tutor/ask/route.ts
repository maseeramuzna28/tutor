// POST /api/tutor/ask — Dual-Mode AI Tutor (Mode 1: VTU Academic RAG, Mode 2: General AI via Groq)
import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/errors';
import { solveAcademicDoubt } from '@/lib/ai/gemini';
import { solveGeneralMode, solveVtuWithGroqFallback } from '@/lib/ai/groq';
import { retrieveContext, detectSubjectFromQuestion, rewriteFollowUpQuery } from '@/lib/rag/retrieval';
import { validateSubjectIsolation } from '@/lib/rag/subjectGuard';
import { createAdminClient } from '@/lib/supabase/admin';
import { getAuthContext } from '@/lib/auth';

export async function POST(req: NextRequest) {
  try {
    let body: any;
    try {
      body = await req.json();
    } catch {
      return apiError('Invalid JSON request body. Expected { question: string }.', 400);
    }

    const question = typeof body?.question === 'string' ? body.question.trim() : '';
    if (!question) {
      return apiError('Question text is required.', 400);
    }

    const auth = await getAuthContext(req);
    const mode: 'vtu' | 'general' = body?.mode === 'general' ? 'general' : 'vtu';
    const userMarks = body?.marks;
    const userSubjectCode = typeof body?.subject_code === 'string' ? body.subject_code.trim() : '';
    const userBranch = (body?.branch === 'CSE-AIML' ? 'CSE-AIML' : 'CSE') as 'CSE' | 'CSE-AIML';
    const semester = Number(body?.semester) || 5;
    const history = Array.isArray(body?.history) ? body.history : [];
    const existingConvId = typeof body?.conversationId === 'string' ? body.conversationId : null;

    let solution: any = null;

    if (mode === 'general') {
      // MODE 2: General AI (Groq primary + Gemini fallback, NO VTU syllabus or marks restrictions)
      const genRes = await solveGeneralMode(question, history);
      solution = {
        mode: 'general',
        provider: genRes.provider,
        model: genRes.model_used,
        subject: genRes.subject,
        concept: genRes.concept,
        spoken_answer: genRes.spoken_answer,
        response: genRes.response,
        steps: genRes.steps,
        quick_revision: genRes.quick_revision,
        grounded: false,
        citations: [],
      };
    } else {
      // MODE 1: VTU Academic RAG Mode (strictly subject-scoped, verified materials)
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey || apiKey.includes('your-')) {
        return apiError('GEMINI_API_KEY is not configured on the server.', 500);
      }

      const detected = detectSubjectFromQuestion(question);
      const subject_code = userSubjectCode || detected?.subject_code || 'BCS503';
      const branch = userBranch || detected?.branch || 'CSE';

      const isolation = validateSubjectIsolation(question, subject_code);
      if (!isolation.allowed && isolation.rejectionMessage) {
        solution = {
          mode: 'vtu',
          provider: 'rag-guard',
          model: 'subject-isolation',
          subject: isolation.selected.fullName,
          subject_code,
          branch,
          semester,
          concept: 'Out of Subject Scope',
          root_cause: '',
          spoken_answer: isolation.rejectionMessage,
          response: isolation.rejectionMessage,
          refresher: '',
          steps: [
            {
              step: 1,
              title: `Subject Isolation (${isolation.selected.shortName})`,
              explanation: isolation.rejectionMessage,
            },
          ],
          citations: [],
          grounded: false,
          insufficient_context: true,
          cross_subject_rejected: true,
          suggested_subject: isolation.detected?.code,
        };
      } else {
        const searchQuery = await rewriteFollowUpQuery(question, history, apiKey);
        const ragContext = await retrieveContext(searchQuery, {
          branch,
          subject_code,
          scheme: '2022',
          userId: auth?.user?.id,
        }).catch(() => null);

        if (!ragContext || !ragContext.chunks || ragContext.chunks.length === 0) {
          const fallbackMsg =
            "I couldn't find sufficient verified information in the selected subject's knowledge base to answer this confidently. Please upload relevant notes or refer to the recommended textbook.";
          solution = {
            mode: 'vtu',
            provider: 'rag-guard',
            model: 'pgvector',
            subject: isolation.selected.fullName,
            subject_code,
            branch,
            semester,
            concept: 'Insufficient Verified Context',
            root_cause: '',
            spoken_answer: fallbackMsg,
            response: fallbackMsg,
            refresher: '',
            steps: [
              {
                step: 1,
                title: `Knowledge Base Check (${isolation.selected.shortName})`,
                explanation: fallbackMsg,
              },
            ],
            citations: [],
            grounded: false,
            insufficient_context: true,
          };
        } else {
          const numericMarks = userMarks === 'auto' || !userMarks ? undefined : (Number(userMarks) as any);
          let ragSolution: any;
          let usedProvider: 'gemini' | 'groq' = 'gemini';

          try {
            ragSolution = await solveAcademicDoubt(
              { question, conversation: history.slice(-6) },
              {
                branch,
                subject_code,
                marks: numericMarks,
                conversationHistory: history,
                ragContext,
              }
            );
          } catch (geminiErr) {
            console.warn('[Tutor VTU] Gemini failed, engaging Groq RAG fallback:', (geminiErr as Error)?.message || geminiErr);
            ragSolution = await solveVtuWithGroqFallback(question, ragContext, history, numericMarks);
            usedProvider = 'groq';
          }

          const rawSteps = Array.isArray(ragSolution?.steps)
            ? ragSolution.steps.map((s: any, idx: number) => ({
                step: s.step ?? idx + 1,
                title: s.title || `Step ${idx + 1}`,
                explanation: s.explanation || '',
                equation_or_code: s.equation_or_code || '',
              }))
            : [];

          solution = {
            mode: 'vtu',
            provider: usedProvider,
            model: ragSolution?.model_used || process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
            subject: ragSolution?.subject || subject_code,
            subject_code,
            branch,
            semester,
            concept: ragSolution?.concept || 'VTU Concept',
            root_cause: ragSolution?.root_cause || '',
            spoken_answer: ragSolution?.spoken_answer || ragSolution?.response || '',
            response: ragSolution?.response || ragSolution?.spoken_answer || '',
            refresher: ragSolution?.refresher || '',
            steps: rawSteps,
            citations: ragSolution?.citations || [],
            grounded: Boolean(ragSolution?.grounded),
            insufficient_context: !ragSolution?.grounded || ragSolution?.abstained === true,
            marks: ragSolution?.target_marks,
            estimated_marks_distribution: ragSolution?.estimated_marks_distribution,
            is_official_marking_scheme: ragSolution?.is_official_marking_scheme,
            quick_revision: ragSolution?.quick_revision,
          };
        }
      }
    }

    // Persist in Supabase ai_conversations & questions if user is authenticated
    let conversationId = existingConvId;
    if (auth?.user?.id) {
      const admin = createAdminClient();
      const assistantMsg = {
        id: `m-${Date.now()}`,
        role: 'assistant',
        question,
        mode,
        answer: solution,
        createdAt: new Date().toISOString(),
      };
      const userMsg = {
        id: `u-${Date.now() - 1}`,
        role: 'user',
        content: question,
        createdAt: new Date().toISOString(),
      };

      if (existingConvId) {
        const { data: existing } = await admin
          .from('ai_conversations')
          .select('messages')
          .eq('id', existingConvId)
          .eq('user_id', auth.user.id)
          .single();

        const updatedMsgs = [...(Array.isArray(existing?.messages) ? existing.messages : []), userMsg, assistantMsg];
        await admin
          .from('ai_conversations')
          .update({ messages: updatedMsgs, updated_at: new Date().toISOString() })
          .eq('id', existingConvId)
          .eq('user_id', auth.user.id);
      } else {
        const { data: createdConv } = await admin
          .from('ai_conversations')
          .insert({
            user_id: auth.user.id,
            mode,
            branch: mode === 'vtu' ? userBranch : null,
            semester: mode === 'vtu' ? semester : null,
            subject_code: mode === 'vtu' ? solution.subject_code : null,
            title: question.slice(0, 120),
            messages: [userMsg, assistantMsg],
          })
          .select('id')
          .single();
        if (createdConv?.id) {
          conversationId = createdConv.id;
        }
      }
    }

    return apiSuccess({
      id: `ans-${Date.now()}`,
      conversationId,
      question,
      isDemo: false,
      ...solution,
    });
  } catch (err: any) {
    console.error('API /api/tutor/ask error:', err);
    return apiError(err?.message || 'Failed to generate tutor response.', 500);
  }
}
