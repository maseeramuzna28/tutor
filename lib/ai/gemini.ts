import { GoogleGenAI } from '@google/genai';
import {
  SolveRequest,
  SolveResponse,
  QuestionStep,
  TutorIntent,
  LearningSolveResponse,
} from '../types/database';
import type { RAGContext, SourceCitation } from '../types/rag';
import { formatContextForPrompt, buildCitations } from '../rag/retrieval';

// ============================================================
// System instruction — base (no RAG)
// ============================================================
const BASE_SYSTEM_INSTRUCTION = `You are TUTO, an empathetic academic tutor for college students in India.
For every user message, first classify its intent as exactly one of: question, learning_request, greeting, acknowledgement, clarification, unrelated.
Use the recent conversation context to resolve follow-ups such as "explain that with an example". Do not treat an unrelated message as an academic request.
Reply naturally and concisely to greetings and acknowledgements. Ask a short helpful follow-up for unrelated messages, without pretending they are academic questions.
For question, learning_request, and clarification intents, explain accurately and step by step. Identify the primary concept and likely prerequisite gap; include an example when useful.
Format mathematics with KaTeX-compatible LaTeX ($...$ or $$...$$) and code in fenced markdown blocks.
Support Mathematics, Computer Science, Engineering, Economics, Biology, Physics, Chemistry, Law, and Medicine.
Treat medical and legal questions as educational only, not professional advice.
Return only a JSON object with this shape:
{
  "intent": "one of the six intent labels",
  "topic": "Short topic label, or empty string if not applicable",
  "response": "The user-facing response; concise conversational reply for non-academic intents, answer summary for learning intents",
  "concept": "Primary concept for academic intents, otherwise empty string",
  "root_cause": "Likely prerequisite gap for academic intents, otherwise empty string",
  "refresher": "Short refresher for academic intents, otherwise empty string",
  "subject": "Primary academic domain for academic intents, otherwise empty string",
  "steps": [
    {
      "step": 1,
      "title": "Title for this step",
      "explanation": "Detailed explanation",
      "equation_or_code": "Optional math equation or code snippet"
    }
  ]
}`;

// ============================================================
// System instruction — RAG-grounded variant
// ============================================================
const RAG_SYSTEM_INSTRUCTION = `You are TUTO, an empathetic academic tutor for VTU (Visvesvaraya Technological University) students in India.
You will receive STUDY MATERIAL EXCERPTS from official VTU 2022 scheme notes and syllabi. You MUST follow these rules:

GROUNDING & ACCURACY RULES (highest priority):
1. Answer ONLY from the provided study material excerpts. Do not invent answers or use unverified external facts.
2. If the answer cannot be found in the excerpts, respond with intent "question" and set "abstained" to true in your response. Begin the response with "I could not find this in the uploaded VTU material for this subject."
3. Cite the source document name and page number in your steps wherever the information comes from (e.g. "[Source: BMATS101_Module1.pdf, page 12]").
4. For mathematical derivations and calculations, show every single step with KaTeX LaTeX ($...$ or $$...$$) and double-check the final answer against the original question before completing.
5. For Theory of Computation (TOC), formal definitions (states, transitions, alphabets, grammars) must strictly match VTU notations.
6. For exam-oriented questions, structure answers marks-wise (e.g. "2-mark answer:", "5-mark answer:").

STYLE RULES:
- Use simple English, step-by-step explanations, and worked examples for complex concepts.
- Format code in fenced markdown blocks with language identifier.
- Support follow-up questions using conversation context.

Classify intent as exactly one of: question, learning_request, greeting, acknowledgement, clarification, unrelated.
Return only a JSON object:
{
  "intent": "one of the six intent labels",
  "topic": "Short topic label",
  "response": "Summary or conversational reply",
  "concept": "Primary concept (academic only)",
  "root_cause": "Likely prerequisite gap (academic only)",
  "refresher": "Short refresher (academic only)",
  "subject": "Subject name",
  "abstained": false,
  "steps": [
    {
      "step": 1,
      "title": "Step title",
      "explanation": "Explanation citing source",
      "equation_or_code": "Optional math equation or code snippet"
    }
  ]
}`;

const styles = {
  simpler: 'Use plain language and intuitive step-by-step reasoning.',
  analogy: 'Explain first with an everyday analogy, then give the technical steps.',
  worked_example: 'Include a complete worked example with intermediate calculations or runnable code.',
} as const;

const intentValues = new Set<TutorIntent>([
  'question',
  'learning_request',
  'greeting',
  'acknowledgement',
  'clarification',
  'unrelated',
]);
const learningIntents = new Set<TutorIntent>(['question', 'learning_request', 'clarification']);
const MAX_CONVERSATION_MESSAGES = 6;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requiredText(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`Gemini returned an invalid ${field} field.`);
  }
  return value.trim();
}

export function parseTutorResponse(responseText: string, question: string): SolveResponse & { abstained?: boolean } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(responseText);
  } catch {
    throw new Error('Gemini returned an invalid structured response.');
  }

  if (!isRecord(parsed) || typeof parsed.intent !== 'string' || !intentValues.has(parsed.intent as TutorIntent)) {
    throw new Error('Gemini returned an invalid intent.');
  }

  const intent = parsed.intent as TutorIntent;
  const topic = typeof parsed.topic === 'string' ? parsed.topic.trim() : '';
  const response = requiredText(parsed.response, 'response');
  const abstained = parsed.abstained === true;

  if (intent === 'greeting' || intent === 'acknowledgement' || intent === 'unrelated') {
    return { intent, topic, response };
  }

  // When model abstains because topic is not in uploaded material, steps can be empty
  if (abstained) {
    return {
      intent,
      topic,
      response,
      spoken_answer: response,
      concept: typeof parsed.concept === 'string' && parsed.concept.trim() ? parsed.concept.trim() : 'Out of Syllabus',
      root_cause: typeof parsed.root_cause === 'string' ? parsed.root_cause.trim() : '',
      refresher: typeof parsed.refresher === 'string' ? parsed.refresher.trim() : '',
      subject: typeof parsed.subject === 'string' && parsed.subject.trim() ? parsed.subject.trim() : 'VTU Curriculum',
      steps: Array.isArray(parsed.steps) ? (parsed.steps as QuestionStep[]) : [],
      abstained: true,
      disclaimer: 'This topic was not found in the uploaded VTU study material.',
    };
  }

  if (!Array.isArray(parsed.steps) || parsed.steps.length === 0 || parsed.steps.length > 12) {
    throw new Error('Gemini returned an invalid explanation steps list.');
  }

  const steps: QuestionStep[] = parsed.steps.map((step, index) => {
    if (!isRecord(step)) {
      throw new Error('Gemini returned an invalid explanation step.');
    }

    return {
      step: typeof step.step === 'number' && Number.isInteger(step.step) ? step.step : index + 1,
      title: requiredText(step.title, 'step title'),
      explanation: requiredText(step.explanation, 'step explanation'),
      equation_or_code: typeof step.equation_or_code === 'string' ? step.equation_or_code : undefined,
    };
  });

  const subject = requiredText(parsed.subject, 'subject');
  const isMedicalOrLegal = /medicine|medical|symptom|legal|law|statute/i.test(`${subject} ${question}`);
  const learningResponse: LearningSolveResponse & { abstained?: boolean } = {
    intent,
    topic,
    response,
    spoken_answer: response,
    concept: requiredText(parsed.concept, 'concept'),
    root_cause: requiredText(parsed.root_cause, 'root cause'),
    refresher: requiredText(parsed.refresher, 'refresher'),
    subject,
    steps,
    abstained,
    disclaimer: isMedicalOrLegal
      ? 'Learning aid only. Not professional medical or legal advice.'
      : abstained
        ? 'This topic was not found in the uploaded VTU study material.'
        : 'Answer grounded in uploaded VTU 2022 study material. Verify with your textbooks.',
  };

  return learningResponse;
}

export interface SolveOptions {
  ragContext?: RAGContext | null;
}

export type SolveResultWithMeta = SolveResponse & {
  grounded: boolean;
  abstained: boolean;
  citations?: SourceCitation[];
  fallback_used?: boolean;
  note?: string;
  model_used?: string;
};

function isRetryableError(err: unknown): boolean {
  if (err instanceof Error) {
    const msg = err.message.toLowerCase();
    if (msg.includes('429') || msg.includes('503') || msg.includes('500') || msg.includes('high demand') || msg.includes('unavailable') || msg.includes('quota') || msg.includes('rate limit')) {
      return true;
    }
  }
  const status = typeof err === 'object' && err !== null && 'status' in err
    ? (err as { status: unknown }).status
    : undefined;
  if (typeof status === 'number' && (status === 429 || status === 503 || status >= 500)) {
    return true;
  }
  return false;
}

function sleepWithJitter(baseMs: number, attempt: number): Promise<void> {
  const backoff = baseMs * Math.pow(2, attempt - 1);
  const jitter = Math.floor(Math.random() * backoff * 0.3);
  return new Promise((resolve) => setTimeout(resolve, backoff + jitter));
}

async function executeGeminiCall(
  ai: GoogleGenAI,
  model: string,
  prompt: string,
  systemInstruction: string,
  isGrounded: boolean,
  timeoutMs = 30_000
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        maxOutputTokens: 2500,
        temperature: isGrounded ? 0.1 : 0.3,
        abortSignal: controller.signal,
      },
    });
    const text = response.text;
    if (!text || text.trim().length === 0) {
      throw new Error('Gemini returned an empty response.');
    }
    return text;
  } finally {
    clearTimeout(timer);
  }
}

export async function solveAcademicDoubt(
  input: SolveRequest,
  options: SolveOptions = {}
): Promise<SolveResultWithMeta> {
  const question = typeof input?.question === 'string' ? input.question.trim() : '';
  if (!question || question.length > 2000) {
    throw new Error('Question must contain between 1 and 2000 characters.');
  }
  if (input.style && !Object.hasOwn(styles, input.style)) {
    throw new Error('Unsupported explanation style.');
  }
  const conversation = input.conversation ?? [];
  if (!Array.isArray(conversation) || conversation.length > MAX_CONVERSATION_MESSAGES ||
      conversation.some((turn) =>
        !isRecord(turn) ||
        (turn.role !== 'user' && turn.role !== 'assistant') ||
        typeof turn.content !== 'string' ||
        turn.content.trim().length === 0 ||
        turn.content.length > 2000
      )) {
    throw new Error('Conversation context is invalid.');
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }

  const { ragContext } = options;
  const isGrounded = !!(ragContext && ragContext.chunks.length > 0);

  const primaryModel = process.env.GEMINI_MODEL || 'gemini-3.5-flash';
  const fallbackModel = process.env.GEMINI_FALLBACK_MODEL || 'gemini-3.5-flash-lite';

  const history = conversation.map((turn) => `${turn.role === 'user' ? 'Student' : 'TUTO'}: ${turn.content}`).join('\n');

  // Build prompt — inject RAG context if available
  let prompt = '';
  if (history) {
    prompt += `Recent conversation:\n${history}\n\n`;
  }
  if (isGrounded) {
    const contextBlock = formatContextForPrompt(ragContext!);
    prompt += `STUDY MATERIAL EXCERPTS (use ONLY these to answer):\n${contextBlock}\n\n`;
  }
  prompt += `Current student message:\n${question}`;
  if (input.style) {
    prompt += `\n\n${styles[input.style]}`;
  }

  const systemInstruction = isGrounded ? RAG_SYSTEM_INSTRUCTION : BASE_SYSTEM_INSTRUCTION;
  const ai = new GoogleGenAI({ apiKey });

  const startTime = Date.now();
  let usedModel = primaryModel;
  let fallbackUsed = false;
  let retriesCount = 0;
  let responseText = '';

  // 1. Attempt primary model with up to 3 retries on 429/503/5xx
  const MAX_PRIMARY_RETRIES = 3;
  let primaryError: unknown = null;

  for (let attempt = 1; attempt <= MAX_PRIMARY_RETRIES; attempt++) {
    try {
      responseText = await executeGeminiCall(ai, primaryModel, prompt, systemInstruction, isGrounded);
      usedModel = primaryModel;
      break;
    } catch (err) {
      primaryError = err;
      retriesCount++;
      if (isRetryableError(err) && attempt < MAX_PRIMARY_RETRIES) {
        console.warn(`[Tutor] Primary model ${primaryModel} attempt ${attempt} failed (retryable). Backing off…`);
        await sleepWithJitter(1000, attempt);
      } else {
        break;
      }
    }
  }

  // 2. If primary failed after retries, engage fallback model for this single request
  if (!responseText) {
    console.warn(`[Tutor] Primary model ${primaryModel} failed after retries. Engaging fallback model: ${fallbackModel}.`);
    try {
      responseText = await executeGeminiCall(ai, fallbackModel, prompt, systemInstruction, isGrounded);
      usedModel = fallbackModel;
      fallbackUsed = true;
    } catch (fallbackErr) {
      // Both failed: report friendly error without leaking internal details
      console.error('[Tutor] Both primary and fallback models failed:', fallbackErr);
      const isRateOrBusy = isRetryableError(primaryError) || isRetryableError(fallbackErr);
      if (isRateOrBusy) {
        throw new Error('The AI tutor is currently busy handling high demand. Please try again shortly.');
      }
      throw new Error('The AI service is temporarily unavailable. Please try again shortly.');
    }
  }

  // 3. Server-side execution telemetry (strictly anonymised — NO student PII logged)
  console.log('[Tutor Execution Log]', JSON.stringify({
    model_used: usedModel,
    primary_model: primaryModel,
    fallback_used: fallbackUsed,
    retries_count: retriesCount,
    duration_ms: Date.now() - startTime,
    grounded: isGrounded,
    status: 'success',
  }));

  const parsed = parseTutorResponse(responseText, question);
  const abstained = (parsed as any).abstained === true;
  const citations = isGrounded ? buildCitations(ragContext!) : undefined;

  const fallbackNote = fallbackUsed
    ? 'Quick answer mode: this answer was generated with a faster model due to high demand.'
    : undefined;

  return {
    ...parsed,
    grounded: isGrounded,
    abstained,
    citations,
    fallback_used: fallbackUsed,
    note: fallbackNote,
    model_used: usedModel,
  };
}
