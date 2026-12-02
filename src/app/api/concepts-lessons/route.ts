// GET & POST /api/concepts-lessons — Unified Concept Cluster & 4-Stage Visual Micro Lessons
import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/errors';
import { GoogleGenAI } from '@google/genai';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireRole } from '@/lib/auth';
import { retrieveContext, detectSubjectFromQuestion } from '@/lib/rag/retrieval';
import { parseGeminiJson } from '@/lib/ai/gemini';

async function generateStageIllustration(
  ai: GoogleGenAI,
  topic: string,
  stage: { stageNumber: number; title: string; focus: string; caption: string; diagramPrompt: string }
): Promise<{ imageUrl: string | null; isAiImage: boolean; fallbackLabels: string[] }> {
  const imageModels = ['gemini-2.5-flash-image', 'gemini-3.1-flash-image-preview'];
  for (const model of imageModels) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 22_000);
      const res = await ai.models.generateContent({
        model,
        contents: `Create a clean, high-contrast, white-background university textbook educational diagram for engineering students.
Topic: ${topic}
Stage ${stage.stageNumber}: ${stage.title}
Concept Focus: ${stage.focus}
Visual Requirements: ${stage.diagramPrompt}
Include crisp readable English labels, arrows showing data/logic flow, and no cluttered decorative backgrounds.`,
        config: {
          responseModalities: ['IMAGE'],
          abortSignal: controller.signal,
        } as any,
      });
      clearTimeout(timer);

      const parts = res.candidates?.[0]?.content?.parts || [];
      for (const part of parts) {
        if (part.inlineData?.data && part.inlineData?.mimeType) {
          return {
            imageUrl: `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`,
            isAiImage: true,
            fallbackLabels: [stage.title, stage.focus, stage.caption],
          };
        }
      }
    } catch (err) {
      console.warn(`[Visual Lesson] Image model ${model} fallback:`, (err as Error)?.message || err);
    }
  }

  return {
    imageUrl: null,
    isAiImage: false,
    fallbackLabels: [stage.title, stage.focus, stage.caption],
  };
}

export async function GET(req: NextRequest) {
  const gate = await requireRole(req);
  if ('errorResponse' in gate) return gate.errorResponse;

  try {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from('concept_lessons')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(20);

    if (error) throw new Error(error.message);
    return apiSuccess(data || []);
  } catch (err: any) {
    return apiError(err?.message || 'Failed to load visual lessons.', 500);
  }
}

export async function POST(req: NextRequest) {
  const gate = await requireRole(req);
  if ('errorResponse' in gate) return gate.errorResponse;

  try {
    const body = await req.json();
    const topic = typeof body?.topic === 'string' ? body.topic.trim() : '';
    const mode: 'vtu' | 'general' = body?.mode === 'general' ? 'general' : 'vtu';
    const subjectOverride = typeof body?.subject_code === 'string' ? body.subject_code.trim() : '';

    if (topic.length < 3) {
      return apiError('Please enter a topic or concept (at least 3 characters).', 400);
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return apiError('GEMINI_API_KEY is not configured on the server.', 500);
    }

    const detected = detectSubjectFromQuestion(topic);
    const subject_code = subjectOverride || detected?.subject_code || 'BCS503';

    let ragSnippet = '';
    let citations: any[] = [];
    if (mode === 'vtu') {
      const ctx = await retrieveContext(topic, {
        branch: detected?.branch || 'CSE',
        subject_code,
        scheme: '2022',
      }).catch(() => null);
      if (ctx && ctx.chunks.length > 0) {
        ragSnippet = ctx.chunks.map((c) => `[${c.original_name} p.${c.page_number || 1}] ${c.content}`).join('\n\n');
        citations = ctx.chunks.map((c) => ({
          document_name: c.original_name,
          page_number: c.page_number,
          subject_code: c.subject_code,
        }));
      }
    }

    const ai = new GoogleGenAI({ apiKey });
    const textModel = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

    const planRes = await ai.models.generateContent({
      model: textModel,
      contents: `Create a clear, intuitive visual learning breakdown for the concept: "${topic}".
${ragSnippet ? `Ground your explanation in this VTU material:\n${ragSnippet}\n` : ''}
Provide:
1. A simple, easy-to-understand 3-4 sentence explanation for college students.
2. FOUR DISTINCT visual stages (Stage 1: Core Idea / Architecture, Stage 2: Step-by-Step Mechanism / Flow, Stage 3: Concrete Walkthrough Example, Stage 4: Edge Cases / Summary Comparison). Each stage must illustrate a DIFFERENT aspect of the concept — never repeat the same diagram.

Return ONLY valid JSON:
{
  "explanation": "Simple clear explanation of the topic",
  "stages": [
    {
      "stageNumber": 1,
      "title": "Stage title",
      "focus": "What this specific visual explains",
      "caption": "2-sentence student takeaway for this visual",
      "diagramPrompt": "Detailed visual layout instructions with exact technical labels and arrows",
      "nodes": ["Input / Start", "Process Step", "Result"]
    }
  ]
}`,
      config: { responseMimeType: 'application/json', temperature: 0.25 },
    });

    const plan = parseGeminiJson<any>(planRes.text || '{}');
    const stages = (Array.isArray(plan.stages) ? plan.stages : []).slice(0, 4);

    // Generate 4 distinct educational illustrations in parallel
    const visualResults = await Promise.all(
      stages.map((st: any, idx: number) =>
        generateStageIllustration(ai, topic, {
          stageNumber: idx + 1,
          title: String(st.title || `Stage ${idx + 1}`),
          focus: String(st.focus || ''),
          caption: String(st.caption || ''),
          diagramPrompt: String(st.diagramPrompt || st.focus || topic),
        })
      )
    );

    const illustrations = stages.map((st: any, idx: number) => ({
      stageNumber: idx + 1,
      title: String(st.title || `Stage ${idx + 1}`),
      focus: String(st.focus || ''),
      caption: String(st.caption || ''),
      nodes: Array.isArray(st.nodes) ? st.nodes : [],
      imageUrl: visualResults[idx]?.imageUrl || null,
      isAiImage: Boolean(visualResults[idx]?.isAiImage),
    }));

    const admin = createAdminClient();
    const { data: saved, error } = await admin
      .from('concept_lessons')
      .insert({
        subject_code: mode === 'vtu' ? subject_code : null,
        topic,
        mode,
        explanation: String(plan.explanation || `Visual breakdown for ${topic}.`),
        illustrations,
        citations,
        created_by: gate.auth.user.id,
      })
      .select()
      .single();

    if (error) throw new Error(error.message);
    return apiSuccess(saved, 201);
  } catch (err: any) {
    console.error('Concept lesson generation error:', err);
    return apiError(err?.message || 'Failed to generate visual lesson.', 500);
  }
}
