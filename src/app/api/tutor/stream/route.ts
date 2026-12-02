// POST /api/tutor/stream — High-speed SSE streaming Model Answer-Key generator with fast/strong tiering & cache
import { NextRequest } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import {
  MODEL_ANSWER_KEY_SYSTEM_PROMPT,
  normalizeAndVerifyAnswerKey,
  selectModelTier,
} from '@/lib/ai/answerKey';
import { buildAnswerCacheKey, getCachedAnswer, setCachedAnswer } from '@/lib/ai/cache';
import { inferMarksFromQuestion, parseGeminiJson } from '@/lib/ai/gemini';
import { retrieveContext, detectSubjectFromQuestion, formatContextForPrompt, buildCitations } from '@/lib/rag/retrieval';
import { retrieveUserPdfChunks, STRICT_PDF_ONLY_SYSTEM_PROMPT } from '@/lib/rag/userPdfRag';
import { validateSubjectIsolation } from '@/lib/rag/subjectGuard';
import { getAuthContext } from '@/lib/auth';
import { createAdminClient } from '@/lib/supabase/admin';

function convertAnswerKeyToSteps(ak: ReturnType<typeof normalizeAndVerifyAnswerKey>) {
  const steps: Array<{
    step: number;
    title: string;
    explanation: string;
    equation_or_code?: string;
    mark_label?: string;
  }> = [];

  for (const b of ak.answer_blocks || []) {
    const parts: string[] = [];
    if (b.content) parts.push(b.content);
    if (b.bullets?.length) parts.push(b.bullets.map((pt) => `• ${pt}`).join('\n'));
    if (b.numerical) {
      if (b.numerical.given?.length) parts.push(`**Given:** ${b.numerical.given.join(', ')}`);
      if (b.numerical.substitution) parts.push(`**Substitution:** ${b.numerical.substitution}`);
      if (b.numerical.working?.length) parts.push(b.numerical.working.join('\n'));
      if (b.numerical.final_answer) parts.push(`**Final Answer:** ${b.numerical.final_answer}`);
      if (b.numerical.verification) parts.push(`**Verification:** ${b.numerical.verification}`);
    }
    steps.push({
      step: steps.length + 1,
      title: `${b.heading}${b.mark_label ? ` (${b.mark_label})` : ''}`,
      explanation: parts.join('\n\n') || b.heading,
      equation_or_code: b.numerical?.formula || undefined,
      mark_label: b.mark_label,
    });
  }

  return steps;
}

function buildNoticeAnswerKey(subject: string, topic: string, heading: string, content: string) {
  return {
    subject,
    topic,
    total_marks: 0,
    question_type: 'theory' as const,
    answer_blocks: [
      {
        id: 'b1',
        kind: 'callout' as const,
        heading,
        content,
        mark_label: '',
        marks: 0,
      },
    ],
    diagrams: [],
    marks: [],
    total_line: '',
  };
}

export async function POST(req: NextRequest) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const question = typeof body?.question === 'string' ? body.question.trim() : '';
  if (!question || question.length < 3) {
    return Response.json({ error: 'Question text (min 3 chars) is required.' }, { status: 400 });
  }

  const mode: 'vtu' | 'general' = body?.mode === 'general' ? 'general' : 'vtu';
  const pdfOnly = body?.pdfOnly === true;
  const pdfDocumentIds: string[] = Array.isArray(body?.pdfDocumentIds)
    ? body.pdfDocumentIds.filter((id: any) => typeof id === 'string' && id.trim().length > 0)
    : [];
  const requestedMarks = body?.marks === 'auto' || !body?.marks ? undefined : Number(body.marks);
  const { targetMarks } = inferMarksFromQuestion(question, requestedMarks as any);
  const detected = detectSubjectFromQuestion(question);
  const subject_code = (typeof body?.subject_code === 'string' && body.subject_code.trim()) || detected?.subject_code || 'BCS503';
  const branch = (body?.branch === 'CSE-AIML' ? 'CSE-AIML' : 'CSE') as 'CSE' | 'CSE-AIML';
  const semester = Number(body?.semester) || 5;

  const auth = await getAuthContext(req).catch(() => null);
  if (pdfOnly && !auth?.user?.id) {
    return Response.json({ error: 'Authentication required to query your uploaded PDFs.' }, { status: 401 });
  }

  const cacheKey = buildAnswerCacheKey({
    question,
    mode: pdfOnly ? `pdf:${auth?.user?.id}:${pdfDocumentIds.sort().join(',')}` : mode,
    marks: targetMarks,
    subject_code: mode === 'vtu' ? subject_code : 'GENERAL',
  });

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      const send = (payload: any) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
        } catch {
          closed = true;
        }
      };

      const startedAt = Date.now();
      try {
        // 1. Instant Cache Hit
        const cached = getCachedAnswer(cacheKey);
        if (cached) {
          send({
            type: 'done',
            cached: true,
            ttftMs: Date.now() - startedAt,
            durationMs: Date.now() - startedAt,
            ...cached,
          });
          return;
        }

        const tier = selectModelTier(question, targetMarks);
        send({
          type: 'meta',
          tier: tier.tier,
          targetMarks,
          needsDiagram: tier.needsDiagram,
        });

        // 2. Context Retrieval: User PDF RAG OR VTU RAG
        let ragContext: any = null;
        let userPdfChunks: Array<{ document_id: string; document_name: string; page_number: number; content: string; similarity: number }> = [];
        let systemPromptToUse = MODEL_ANSWER_KEY_SYSTEM_PROMPT;

        if (pdfOnly && pdfDocumentIds.length > 0 && auth?.user?.id) {
          const pdfRes = await retrieveUserPdfChunks(
            auth.user.id,
            pdfDocumentIds,
            question,
            6,
            mode === 'vtu' ? subject_code : undefined
          );
          userPdfChunks = pdfRes.chunks;

          if (userPdfChunks.length === 0) {
            const topicHint = pdfRes.sampleTopics.length
              ? `Try checking topics found in your PDF such as: ${pdfRes.sampleTopics.slice(0, 3).join('; ')}.`
              : 'Try asking about a heading or term directly mentioned in your uploaded PDF (or check that the PDF belongs to your selected subject).';
            const notCoveredKey = buildNoticeAnswerKey(
              'Uploaded PDF',
              'Not Covered in PDF',
              'PDF Coverage Check',
              `This is not covered in the uploaded PDF. ${topicHint}`
            );
            send({
              type: 'done',
              cached: false,
              ttftMs: Date.now() - startedAt,
              durationMs: Date.now() - startedAt,
              id: `pdf-miss-${Date.now()}`,
              question,
              mode,
              pdfOnly: true,
              coveredInPdf: false,
              provider: 'rag',
              model: 'pgvector',
              answerKey: notCoveredKey,
              steps: convertAnswerKeyToSteps(notCoveredKey),
              citations: [],
              grounded: false,
              marks: targetMarks,
            });
            return;
          }

          systemPromptToUse = STRICT_PDF_ONLY_SYSTEM_PROMPT;
        } else if (mode === 'vtu') {
          // Strict backend cross-subject isolation check BEFORE retrieval or LLM
          const isolation = validateSubjectIsolation(question, subject_code);
          if (!isolation.allowed && isolation.rejectionMessage) {
            const rejectedKey = buildNoticeAnswerKey(
              isolation.selected.fullName,
              'Out of Subject Scope',
              `Subject Isolation (${isolation.selected.shortName})`,
              isolation.rejectionMessage
            );
            send({
              type: 'done',
              cached: false,
              ttftMs: Date.now() - startedAt,
              durationMs: Date.now() - startedAt,
              id: `subj-reject-${Date.now()}`,
              question,
              mode,
              subject_code,
              crossSubjectRejected: true,
              suggestedSubject: isolation.detected?.code,
              provider: 'rag-guard',
              model: 'subject-isolation',
              answerKey: rejectedKey,
              steps: convertAnswerKeyToSteps(rejectedKey),
              citations: [],
              grounded: false,
              marks: targetMarks,
            });
            return;
          }

          ragContext = await retrieveContext(question, {
            branch,
            subject_code,
            scheme: '2022',
            userId: auth?.user?.id,
          }).catch(() => null);

          if (!ragContext || !ragContext.chunks || ragContext.chunks.length === 0) {
            const fallbackMsg =
              "I couldn't find sufficient verified information in the selected subject's knowledge base to answer this confidently. Please upload relevant notes or refer to the recommended textbook.";
            const insufficientKey = buildNoticeAnswerKey(
              isolation.selected.fullName,
              'Insufficient Verified Context',
              `Knowledge Base Check (${isolation.selected.shortName})`,
              fallbackMsg
            );
            send({
              type: 'done',
              cached: false,
              ttftMs: Date.now() - startedAt,
              durationMs: Date.now() - startedAt,
              id: `rag-miss-${Date.now()}`,
              question,
              mode,
              subject_code,
              insufficientContext: true,
              provider: 'rag-guard',
              model: 'pgvector',
              answerKey: insufficientKey,
              steps: convertAnswerKeyToSteps(insufficientKey),
              citations: [],
              grounded: false,
              marks: targetMarks,
            });
            return;
          }
        }

        const isGrounded = pdfOnly ? userPdfChunks.length > 0 : Boolean(ragContext?.chunks?.length);
        const contextSection = pdfOnly
          ? `UPLOADED PDF CONTEXT CHUNKS (use ONLY these):\n${userPdfChunks
              .map((c, idx) => `--- [Chunk ${idx + 1} | File: ${c.document_name} | p. ${c.page_number}] ---\n${c.content}`)
              .join('\n\n')}\n\n`
          : isGrounded
          ? `VERIFIED SYLLABUS EXCERPTS:\n${formatContextForPrompt(ragContext)}\n\n`
          : '';

        const userPrompt = `${contextSection}Question (${targetMarks} Marks): ${question}
Target Total Marks: ${targetMarks}
${tier.needsDiagram ? 'A labeled inline SVG diagram is MANDATORY in diagrams[].' : ''}
Ensure marks[] sums EXACTLY to ${targetMarks} and end with "Total = ${targetMarks} M".`;

        let rawText = '';
        let ttftMs = 0;
        let usedProvider: 'groq' | 'gemini' = 'gemini';
        let usedModel = tier.geminiModel;

        const groqKey = process.env.GROQ_API_KEY;
        const geminiKey = process.env.GEMINI_API_KEY;
        const preferGroq = mode === 'general' && groqKey && !groqKey.includes('your-');

        if (preferGroq) {
          const groqModels = Array.from(new Set([tier.groqModel, 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b']));
          for (const gModel of groqModels) {
            try {
              usedProvider = 'groq';
              usedModel = gModel;
              const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
                method: 'POST',
                headers: {
                  Authorization: `Bearer ${groqKey}`,
                  'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                  model: gModel,
                  messages: [
                    { role: 'system', content: systemPromptToUse },
                    { role: 'user', content: userPrompt },
                  ],
                  response_format: { type: 'json_object' },
                  temperature: 0.2,
                  max_tokens: targetMarks >= 8 ? 2200 : 1600,
                  stream: true,
                }),
              });

              if (!res.ok || !res.body) {
                throw new Error(`Groq ${gModel} stream HTTP ${res.status}`);
              }

              const reader = res.body.getReader();
              const dec = new TextDecoder();
              let buf = '';
              while (true) {
                const { value, done } = await reader.read();
                if (done) break;
                buf += dec.decode(value, { stream: true });
                const lines = buf.split('\n');
                buf = lines.pop() || '';
                for (const line of lines) {
                  const trimmed = line.trim();
                  if (!trimmed.startsWith('data:')) continue;
                  const payload = trimmed.slice(5).trim();
                  if (payload === '[DONE]') continue;
                  try {
                    const parsedChunk = JSON.parse(payload);
                    const delta = parsedChunk?.choices?.[0]?.delta?.content;
                    if (delta) {
                      if (!ttftMs) ttftMs = Date.now() - startedAt;
                      rawText += delta;
                      send({ type: 'delta', text: delta });
                    }
                  } catch {}
                }
              }
              if (rawText) break;
            } catch (groqErr) {
              console.warn(`[Stream] Groq ${gModel} fallback:`, (groqErr as Error)?.message);
              rawText = '';
            }
          }
        }

        if (!rawText && geminiKey) {
          usedProvider = 'gemini';
          const models = Array.from(
            new Set([tier.geminiModel, 'gemini-3.5-flash-lite', 'gemini-3-flash-preview', 'gemini-flash-latest'])
          );
          const ai = new GoogleGenAI({ apiKey: geminiKey });

          for (const m of models) {
            try {
              usedModel = m;
              const streamRes = await ai.models.generateContentStream({
                model: m,
                contents: userPrompt,
                config: {
                  systemInstruction: systemPromptToUse,
                  responseMimeType: 'application/json',
                  temperature: 0.2,
                  maxOutputTokens: targetMarks >= 8 ? 3400 : 2400,
                },
              });
              for await (const chunk of streamRes) {
                const delta = chunk.text || '';
                if (delta) {
                  if (!ttftMs) ttftMs = Date.now() - startedAt;
                  rawText += delta;
                  send({ type: 'delta', text: delta });
                }
              }
              if (rawText) break;
            } catch (gemErr) {
              console.warn(`[Stream] Gemini ${m} failed:`, (gemErr as Error)?.message);
              rawText = '';
              await new Promise((r) => setTimeout(r, 900));
            }
          }
        }

        if (!rawText) {
          throw new Error('Both Gemini and Groq streaming models are temporarily unavailable.');
        }

        const parsedJson = parseGeminiJson<any>(rawText) || {};
        const isPdfMentionWithoutAnswer = pdfOnly && parsedJson?.covered_in_pdf === false;
        const answerKey = isPdfMentionWithoutAnswer
          ? buildNoticeAnswerKey(
              'Uploaded PDF',
              parsedJson?.topic || 'No Answer Detected in PDF',
              parsedJson?.answer_blocks?.[0]?.heading || 'Mention Found — No Answer Detected',
              parsedJson?.answer_blocks?.[0]?.content ||
                `Found "${question}" in your uploaded PDF, but no answer was detected inside the document. Turn off 'Only from my PDF' to answer from the VTU knowledge base, or upload notes containing the solution.`
            )
          : normalizeAndVerifyAnswerKey(
              parsedJson,
              targetMarks,
              question.slice(0, 60),
              pdfOnly ? false : tier.needsDiagram
            );
        const steps = convertAnswerKeyToSteps(answerKey);
        const citations = pdfOnly
          ? userPdfChunks.map((c) => ({
              document_name: c.document_name,
              page_number: c.page_number,
              subject_code: 'PDF',
              excerpt: c.content.slice(0, 260),
            }))
          : isGrounded
          ? buildCitations(ragContext)
          : [];

        const finalResult = {
          id: `ak-${Date.now()}`,
          question,
          mode,
          provider: usedProvider,
          model: usedModel,
          subject: answerKey.subject,
          subject_code: mode === 'vtu' ? subject_code : undefined,
          branch,
          semester,
          concept: answerKey.topic,
          spoken_answer: answerKey.answer_blocks?.[0]?.content || answerKey.topic,
          response: answerKey.answer_blocks?.[0]?.content || answerKey.topic,
          steps,
          answerKey,
          citations,
          grounded: isGrounded,
          insufficient_context: mode === 'vtu' && !isGrounded,
          marks: targetMarks,
        };

        setCachedAnswer(cacheKey, finalResult);

        // Save conversation asynchronously if authenticated (non-blocking for speed)
        getAuthContext(req)
          .then(async (auth) => {
            if (!auth?.user?.id) return;
            const admin = createAdminClient();
            await admin.from('ai_conversations').insert({
              user_id: auth.user.id,
              mode,
              branch: mode === 'vtu' ? branch : null,
              semester: mode === 'vtu' ? semester : null,
              subject_code: mode === 'vtu' ? subject_code : null,
              title: question.slice(0, 120),
              messages: [
                { id: `u-${Date.now()}`, role: 'user', content: question, createdAt: new Date().toISOString() },
                { id: `m-${Date.now()}`, role: 'assistant', question, mode, answer: finalResult, createdAt: new Date().toISOString() },
              ],
            });
          })
          .catch(() => {});

        send({
          type: 'done',
          cached: false,
          ttftMs: ttftMs || Date.now() - startedAt,
          durationMs: Date.now() - startedAt,
          ...finalResult,
        });
      } catch (err: any) {
        send({
          type: 'error',
          error: err?.message || 'Streaming failed.',
        });
      } finally {
        closed = true;
        try {
          controller.close();
        } catch {}
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
    },
  });
}
