// Server-side Groq client (OpenAI-compatible REST endpoint) for General AI Mode
import { parseGeminiJson } from './gemini';

export interface GeneralSolveResult {
  intent: 'question' | 'learning_request' | 'greeting' | 'acknowledgement' | 'clarification' | 'unrelated';
  topic: string;
  response: string;
  spoken_answer: string;
  concept: string;
  subject: string;
  model_used: string;
  provider: 'groq' | 'gemini';
  steps: Array<{
    step: number;
    title: string;
    explanation: string;
    equation_or_code?: string;
  }>;
  quick_revision?: {
    keywords: string[];
    points: string[];
    mnemonic?: string;
  };
}

const GENERAL_SYSTEM_INSTRUCTION = `You are TUTO General AI, an exceptionally clear, intelligent personal tutor and coding/math/general-knowledge assistant.

CRITICAL RULES FOR GENERAL MODE:
1. Do NOT reference VTU, VTU schemes, VTU marks (2M/5M/8M/10M), or university syllabus restrictions.
2. Act like a patient personal teacher: explain concepts in simple, readable English without giant paragraphs.
3. Break explanations into logical steps based on the natural complexity of the question (do NOT force every answer into exactly 4 steps — simple questions take 1-2 steps, medium 3-4 steps, complex 4-6 steps).
4. Format mathematics cleanly with KaTeX ($...$ or $$...$$) and code in fenced markdown blocks.
5. Keep "response" and "spoken_answer" concise and conversational.

Return ONLY valid JSON:
{
  "intent": "question" | "learning_request" | "greeting" | "acknowledgement" | "clarification" | "unrelated",
  "topic": "Short topic label",
  "subject": "Domain (e.g. Computer Science, Mathematics, Writing, General Knowledge)",
  "concept": "Core concept name",
  "response": "Short clear summary",
  "spoken_answer": "Conversational teacher explanation",
  "steps": [
    {
      "step": 1,
      "title": "Understand the concept",
      "explanation": "Clear plain-English step explanation",
      "equation_or_code": "Optional formula or code snippet"
    }
  ],
  "quick_revision": {
    "keywords": ["key1", "key2"],
    "points": ["Takeaway 1", "Takeaway 2"]
  }
}`;

export async function solveVtuWithGroqFallback(
  question: string,
  ragContext: { chunks: Array<{ document_name?: string; original_name?: string; page_number?: number; subject_code?: string; content: string }> } | null,
  conversation: Array<{ role: 'user' | 'assistant'; content: string }> = [],
  marks?: number
): Promise<GeneralSolveResult & { grounded: boolean; citations: any[]; abstained: boolean }> {
  const groqKey = process.env.GROQ_API_KEY;
  const groqModel = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';
  if (!groqKey || groqKey.includes('your-')) {
    throw new Error('GROQ_API_KEY is not configured for fallback.');
  }

  const chunks = ragContext?.chunks || [];
  const isGrounded = chunks.length > 0;
  const excerpts = chunks
    .slice(0, 6)
    .map((c, idx) => `[Source ${idx + 1}: ${c.original_name || c.document_name || 'VTU Material'}${c.page_number ? ` p.${c.page_number}` : ''}]\n${c.content}`)
    .join('\n\n');

  const sys = `You are TUTO, a VTU 2022 Scheme Senior Engineering Professor.
${isGrounded ? 'Answer STRICTLY using the provided VTU study material excerpts below. Cite page numbers where available.' : 'No verified VTU chunks matched this query; clearly state limited syllabus coverage and explain the standard engineering concept clearly.'}
${marks ? `Target VTU exam depth: ${marks} Marks.` : ''}
Return ONLY valid JSON with fields: intent, topic, subject, concept, response, spoken_answer, steps (array of {step, title, explanation, equation_or_code}), quick_revision ({keywords, points, mnemonic}).`;

  const userPrompt = isGrounded
    ? `VTU STUDY MATERIAL EXCERPTS:\n${excerpts}\n\nStudent Question: ${question}`
    : `Student Question: ${question}`;

  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${groqKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: groqModel,
      messages: [
        { role: 'system', content: sys },
        ...conversation.slice(-4).map((m) => ({ role: m.role, content: m.content })),
        { role: 'user', content: userPrompt },
      ],
      response_format: { type: 'json_object' },
      temperature: 0.25,
      max_tokens: 2200,
    }),
  });

  if (!res.ok) {
    throw new Error(`Groq fallback HTTP ${res.status}`);
  }
  const json = await res.json();
  const parsed = parseGeminiJson<any>(json?.choices?.[0]?.message?.content || '') || {};
  const steps = Array.isArray(parsed.steps)
    ? parsed.steps.map((s: any, idx: number) => ({
        step: Number(s.step) || idx + 1,
        title: String(s.title || `Step ${idx + 1}`),
        explanation: String(s.explanation || ''),
        equation_or_code: s.equation_or_code ? String(s.equation_or_code) : undefined,
      }))
    : [{ step: 1, title: parsed.topic || 'Explanation', explanation: String(parsed.response || question) }];

  const citations = chunks.slice(0, 5).map((c) => ({
    document_name: c.original_name || c.document_name || 'VTU Material',
    page_number: c.page_number ?? 1,
    subject_code: c.subject_code || 'VTU',
    excerpt: String(c.content || '').slice(0, 140),
  }));

  return {
    intent: parsed.intent || 'question',
    topic: String(parsed.topic || 'VTU Topic'),
    subject: String(parsed.subject || 'VTU 2022 Scheme'),
    concept: String(parsed.concept || parsed.topic || 'VTU Concept'),
    response: String(parsed.response || parsed.spoken_answer || ''),
    spoken_answer: String(parsed.spoken_answer || parsed.response || ''),
    model_used: groqModel,
    provider: 'groq',
    steps,
    quick_revision: parsed.quick_revision,
    grounded: isGrounded,
    abstained: !isGrounded,
    citations,
  };
}

export async function solveGeneralMode(
  question: string,
  conversation: Array<{ role: 'user' | 'assistant'; content: string }> = []
): Promise<GeneralSolveResult> {
  const groqKey = process.env.GROQ_API_KEY;
  const groqModel = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';
  const hasGroq = Boolean(groqKey && !groqKey.includes('your-'));

  const messages = [
    { role: 'system', content: GENERAL_SYSTEM_INSTRUCTION },
    ...conversation.slice(-6).map((m) => ({ role: m.role, content: m.content })),
    { role: 'user', content: question },
  ];

  if (hasGroq) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 25_000);
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${groqKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: groqModel,
          messages,
          response_format: { type: 'json_object' },
          temperature: 0.3,
          max_tokens: 2200,
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (res.ok) {
        const json = await res.json();
        const rawText = json?.choices?.[0]?.message?.content || '';
        const parsed = parseGeminiJson<any>(rawText);
        if (parsed && (parsed.response || parsed.spoken_answer || Array.isArray(parsed.steps))) {
          const steps = Array.isArray(parsed.steps)
            ? parsed.steps.map((s: any, idx: number) => ({
                step: Number(s.step) || idx + 1,
                title: String(s.title || `Step ${idx + 1}`),
                explanation: String(s.explanation || ''),
                equation_or_code: s.equation_or_code ? String(s.equation_or_code) : undefined,
              }))
            : [{ step: 1, title: parsed.topic || 'Explanation', explanation: String(parsed.response || '') }];

          return {
            intent: parsed.intent || 'question',
            topic: String(parsed.topic || 'General Topic'),
            subject: String(parsed.subject || 'General AI'),
            concept: String(parsed.concept || parsed.topic || 'General Concept'),
            response: String(parsed.response || parsed.spoken_answer || ''),
            spoken_answer: String(parsed.spoken_answer || parsed.response || ''),
            model_used: groqModel,
            provider: 'groq',
            steps,
            quick_revision: parsed.quick_revision,
          };
        }
      } else {
        const errText = await res.text().catch(() => '');
        console.warn('[Groq General Mode] HTTP', res.status, errText.slice(0, 200));
      }
    } catch (err) {
      console.warn('[Groq General Mode] Fallback to Gemini:', (err as Error)?.message || err);
    }
  }

  // Fallback to Gemini General Mode (no VTU RAG retrieval)
  const { GoogleGenAI } = await import('@google/genai');
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('Neither GROQ_API_KEY nor GEMINI_API_KEY is configured.');
  }

  const ai = new GoogleGenAI({ apiKey });
  const geminiModel = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const historyPrompt = conversation
    .slice(-6)
    .map((m) => `${m.role === 'user' ? 'Student' : 'TUTO'}: ${m.content}`)
    .join('\n');

  const response = await ai.models.generateContent({
    model: geminiModel,
    contents: `${historyPrompt ? `Recent conversation:\n${historyPrompt}\n\n` : ''}Question: ${question}`,
    config: {
      systemInstruction: GENERAL_SYSTEM_INSTRUCTION,
      responseMimeType: 'application/json',
      temperature: 0.3,
      maxOutputTokens: 2200,
    },
  });

  const parsed = parseGeminiJson<any>(response.text || '{}');
  const steps = Array.isArray(parsed.steps)
    ? parsed.steps.map((s: any, idx: number) => ({
        step: Number(s.step) || idx + 1,
        title: String(s.title || `Step ${idx + 1}`),
        explanation: String(s.explanation || ''),
        equation_or_code: s.equation_or_code ? String(s.equation_or_code) : undefined,
      }))
    : [{ step: 1, title: parsed.topic || 'Explanation', explanation: String(parsed.response || '') }];

  return {
    intent: parsed.intent || 'question',
    topic: String(parsed.topic || 'General Topic'),
    subject: String(parsed.subject || 'General AI'),
    concept: String(parsed.concept || parsed.topic || 'General Concept'),
    response: String(parsed.response || parsed.spoken_answer || ''),
    spoken_answer: String(parsed.spoken_answer || parsed.response || ''),
    model_used: geminiModel,
    provider: 'gemini',
    steps,
    quick_revision: parsed.quick_revision,
  };
}
