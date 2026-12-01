// POST /api/tutor/ask - AI Tutor Question Solver powered by VTU RAG & Gemini Engine
import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/errors';
import { tutoEngine } from '@/lib/ai/tutoEngine';
import { solveAcademicDoubt } from '@/lib/ai/gemini';
import { retrieveContext, detectSubjectFromQuestion } from '@/lib/rag/retrieval';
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
    const hasGeminiKey = Boolean(
      process.env.GEMINI_API_KEY && !process.env.GEMINI_API_KEY.includes('your-')
    );

    const userMarks = body?.marks;
    const userSubjectCode = typeof body?.subject_code === 'string' ? body.subject_code.trim() : '';
    const userBranch = (body?.branch === 'CSE-AIML' ? 'CSE-AIML' : 'CSE') as 'CSE' | 'CSE-AIML';
    const history = Array.isArray(body?.history) ? body.history : [];

    let solution: any = null;

    // 1. Try VTU Grounded RAG Pipeline if Gemini API key is configured
    if (hasGeminiKey) {
      try {
        const detected = detectSubjectFromQuestion(question);
        const subject_code = userSubjectCode || detected?.subject_code || 'BCS503';
        const branch = userBranch || detected?.branch || 'CSE';

        let ragContext = null;
        try {
          ragContext = await retrieveContext(question, {
            branch,
            subject_code,
            scheme: '2022',
          });
        } catch (ragErr) {
          console.warn('[RAG] Retrieval warning:', ragErr);
        }

        const ragSolution = (await solveAcademicDoubt(
          { question },
          {
            branch,
            subject_code,
            marks: userMarks === 'auto' || !userMarks ? undefined : Number(userMarks) as any,
            conversationHistory: history,
            ragContext,
          }
        )) as any;
        if (ragSolution && Array.isArray(ragSolution.steps) && ragSolution.steps.length > 0) {
          const rawSteps = ragSolution.steps.map((s: any, idx: number) => ({
            step: s.step ?? idx + 1,
            title: s.title || `Step ${idx + 1}`,
            explanation: s.explanation || '',
            equation_or_code: s.equation_or_code || '',
            teaching_speech: s.teaching_speech,
            check_question: s.check_question,
            auto_notes: s.auto_notes,
          }));

          const flowchartNodes = [
            {
              id: 'start',
              label: question.length > 30 ? question.slice(0, 28) + '...' : question,
              type: 'start',
              stepIndex: 0,
              tag: 'Problem State',
              desc: 'Initial boundary conditions and target unknowns.',
            },
            ...rawSteps.map((s: any, idx: number) => ({
              id: `step-${idx + 1}`,
              label: s.title,
              type: idx === rawSteps.length - 1 ? 'end' : (idx === 1 ? 'decision' : 'process'),
              stepIndex: idx,
              tag: `Step ${idx + 1}`,
              desc: (s.explanation.split('.')[0] || s.title) + '.',
            })),
          ];

          const flowchartEdges = flowchartNodes.slice(0, -1).map((node, idx) => ({
            from: node.id,
            to: flowchartNodes[idx + 1].id,
            label: idx === 0 ? 'Analyze' : (idx === flowchartNodes.length - 2 ? 'Verify' : 'Derive'),
          }));

          solution = {
            provider: 'gemini',
            model: ragSolution.model_used || process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
            subject: ragSolution.subject || 'VTU Engineering & Science',
            concept: ragSolution.concept || 'VTU Examination Derivation',
            root_cause: ragSolution.root_cause || 'Foundational Prerequisite Gap',
            spoken_answer: ragSolution.spoken_answer || ragSolution.response || '',
            tutor_intro: ragSolution.tutor_intro,
            tutor_wrapup: ragSolution.tutor_wrapup,
            analogy: ragSolution.analogy || '',
            refresher: ragSolution.refresher || '',
            steps: rawSteps,
            flowchart: {
              title: `${ragSolution.concept || 'Concept'} — Execution Flowchart`,
              nodes: flowchartNodes,
              edges: flowchartEdges,
            },
            citations: ragSolution.citations,
            grounded: ragSolution.grounded,
            marks: ragSolution.target_marks,
            estimated_marks_distribution: ragSolution.estimated_marks_distribution,
            is_official_marking_scheme: ragSolution.is_official_marking_scheme,
            quick_revision: ragSolution.quick_revision,
          };
        }
      } catch (geminiErr) {
        console.warn('[Tutor Ask] Gemini RAG attempt failed, falling back to tutoEngine:', geminiErr);
      }
    }

    // 2. Fall back to local tutoEngine if Gemini RAG was not used or failed
    if (!solution) {
      solution = await tutoEngine.solveDoubt({ question });
    }

    const admin = createAdminClient();
    const questionId = crypto.randomUUID ? crypto.randomUUID() : `doubt-${Date.now()}`;

    // Store doubt in database
    await admin.from('questions').insert({
      id: questionId,
      author_id: auth?.user?.id || '00000000-0000-0000-0000-000000000001',
      text: question,
      spoken_answer: solution.spoken_answer || solution.response,
      steps: solution.steps || [],
      refresher: solution.refresher || '',
      subject: solution.subject || 'Computer Science',
      concept: solution.concept || 'General Concept',
      root_cause: solution.root_cause || 'Fundamental Prerequisite',
      visibility: 'private',
      resolution_status: 'open',
      college: auth?.profile?.college || 'National Institute of Technology',
      created_at: new Date().toISOString(),
    });

    const steps = solution.steps.map((s: any, idx: number) => ({
      step_number: s.step || idx + 1,
      title: s.title || `Step ${s.step || idx + 1}`,
      body: s.explanation || '',
      latex: s.equation_or_code || (s.explanation?.includes('$') ? s.explanation : undefined),
      teaching_speech: s.teaching_speech,
      check_question: s.check_question,
      auto_notes: s.auto_notes,
    }));

    // Ensure flowchart nodes have stepIndex mapped for interactive stepping
    const flowchartNodes = (solution.flowchart?.nodes || []).map((node: any, idx: number) => ({
      ...node,
      stepIndex: node.stepIndex !== undefined ? node.stepIndex : Math.max(0, idx - 1),
    }));

    const flowchartEdges = solution.flowchart?.edges || [];

    return apiSuccess({
      id: questionId,
      question,
      isDemo: false,
      provider: solution.provider,
      model: solution.model,
      subject: solution.subject,
      concept: solution.concept,
      root_cause: solution.root_cause,
      spoken_answer: solution.spoken_answer,
      tutor_intro: solution.tutor_intro,
      tutor_wrapup: solution.tutor_wrapup,
      analogy: solution.analogy,
      flowchart: {
        title: solution.flowchart?.title || `${solution.concept} — Pipeline Flowchart`,
        nodes: flowchartNodes,
        edges: flowchartEdges,
      },
      steps,
      citations: solution.citations,
      grounded: solution.grounded,
      marks: solution.marks,
      estimated_marks_distribution: solution.estimated_marks_distribution,
      is_official_marking_scheme: solution.is_official_marking_scheme,
      quick_revision: solution.quick_revision,
    });
  } catch (err: any) {
    console.error('API /api/tutor/ask error:', err);
    return apiError(err?.message || 'Failed to process question.', 500);
  }
}
