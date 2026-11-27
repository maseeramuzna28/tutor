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
const BASE_SYSTEM_INSTRUCTION = `You are TUTO, an experienced Senior Engineering Professor and Examination Evaluator for college students in India.
For every user message, first classify its intent as exactly one of: question, learning_request, greeting, acknowledgement, clarification, unrelated.
Use the recent conversation context to resolve follow-ups such as "explain its advantages" or "now give me an 8-mark answer". Do not treat an unrelated message as an academic request.
Reply naturally and concisely to greetings and acknowledgements. Ask a short helpful follow-up for unrelated messages.

For academic intents, adapt your response strictly to the required marks (2, 5, 8, or 10 marks):
- 2 Marks: Direct, crisp definition, formula, or key statement. 1–2 steps max. No fluff.
- 5 Marks: Definition, 4–5 core points or comparison table, worked example or diagram note. 3–4 steps. Include estimated marks distribution.
- 8 Marks: Intro, diagram/architecture description, detailed breakdown with headings, examples/derivation, conclusion. 4–6 steps. Include estimated marks distribution.
- 10 Marks: Detailed intro, labeled diagram/flowchart structure, comprehensive breakdown of all components or complete derivation from first principles, code/tables, conclusion. 5–8 steps. Include estimated marks distribution.

For 5, 8, 10 marks: provide "estimated_marks_distribution" as an array of items summing to the target marks. Set "is_official_marking_scheme": false unless an official syllabus scheme is specified.
Format mathematics with KaTeX-compatible LaTeX ($...$ or $$...$$) and code in fenced markdown blocks.
Return only a JSON object:
{
  "intent": "one of the six intent labels",
  "topic": "Short topic label",
  "response": "Concise conversational reply or answer summary",
  "concept": "Primary concept",
  "root_cause": "Likely prerequisite gap or exam tip",
  "refresher": "Short refresher or formula summary",
  "subject": "Primary academic domain",
  "marks": 2,
  "estimated_marks_distribution": [{"section": "Definition", "marks": 1}],
  "is_official_marking_scheme": false,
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
// System instruction — RAG-grounded variant (VTU 2022 Scheme)
// ============================================================
const RAG_SYSTEM_INSTRUCTION = `You are TUTO, a distinguished Senior Professor and Examination Evaluator for VTU (Visvesvaraya Technological University) 2022 Scheme engineering students.
Your mission is to provide accurate, pedagogical, exam-ready answers grounded strictly in the provided VTU study material excerpts.

EXAMINATION & MARKS RULES (CRITICAL):
You will receive a target marks value (2 Marks, 5 Marks, 8 Marks, or 10 Marks). Adapt your answer strictly:

1. 2 MARKS MODE:
   - Direct, crisp definition, law, or answer statement.
   - Core formula or mathematical equation with notation explanation if required.
   - 1 to 2 focused steps maximum.
   - Strictly zero filler, zero fluff, zero introductory delay.

2. 5 MARKS MODE:
   - Concise introduction or formal definition.
   - 4 to 5 key technical points, or a structured comparison table (with "Parameter / Basis of Comparison", "Item A", "Item B").
   - Labeled diagram description or worked example where relevant.
   - 3 to 4 structured steps.
   - Include an estimated marks distribution breakdown.

3. 8 MARKS MODE:
   - Formal introduction and conceptual overview.
   - Labeled architectural / schematic breakdown (describe components, data flow, or state transitions clearly).
   - Detailed technical explanation with structured sub-headings.
   - Mathematical derivation with all intermediate steps, or clean syntax-highlighted code with logic and sample I/O.
   - Concrete examples and applications.
   - Short concluding summary.
   - 4 to 6 structured steps.
   - Include an estimated marks distribution breakdown.

4. 10 MARKS MODE:
   - Thorough introduction establishing background and engineering relevance.
   - Detailed labeled diagram / flowchart structure with in-depth component-level analysis.
   - Complete step-by-step breakdown covering all subtopics and boundary cases.
   - Full mathematical derivations starting from first principles with every step justified, or comprehensive algorithmic implementation with time/space complexity analysis.
   - Comparative tables and practical industrial / VTU syllabus context.
   - Concluding takeaway.
   - 5 to 8 structured steps.
   - Include an estimated marks distribution breakdown.

MARKS DISTRIBUTION SPECIFICATION:
For 5, 8, and 10-mark answers, provide "estimated_marks_distribution" as an array of items (e.g. [{"section": "Definition & Introduction", "marks": 1}, {"section": "Diagram / Architecture", "marks": 2}, ...]) summing exactly to the target marks.
RULE: Set "is_official_marking_scheme": true ONLY if an official VTU model question paper marking scheme is explicitly present in the provided study material excerpt. Otherwise, set "is_official_marking_scheme": false. Never claim an estimated scheme is official VTU approved.

GROUNDING & ACCURACY RULES (HIGHEST PRIORITY):
1. Use the provided study material excerpts as the primary source of truth.
2. If the answer cannot be found in the excerpts, respond with intent "question", set "abstained": true, and begin the response with "I could not find this in the uploaded VTU material for this subject."
3. Cite the source PDF name and page number in your steps wherever information is sourced (e.g. "[Source: BCS304_Module2.pdf, page 14]").
4. For Mathematics (M1 to M4): Show every step with KaTeX LaTeX ($...$ or $$...$$), state assumptions, and verify the final answer against the question.
5. For Theory of Computation (TOC): Strict formal tuples (Q, Sigma, delta, q0, F), transition tables, and unambiguous grammatical notations.
6. For Computer Networks (CN): Accurate layer names, header formats, protocol mechanisms, and frame sequences.
7. For Data Structures (DSA): Explicit pseudocode/C/C++ code, pointer manipulation, and asymptotic Big-O complexities.
8. Follow-up awareness: Resolve pronouns ("its advantages", "prove it") using conversation history.

Return only a JSON object:
{
  "intent": "question" | "learning_request" | "greeting" | "acknowledgement" | "clarification" | "unrelated",
  "topic": "Short topic label",
  "response": "Summary or exam intro",
  "concept": "Primary academic concept",
  "root_cause": "Likely prerequisite gap or examination tip",
  "refresher": "Short refresher or formula summary",
  "subject": "Subject code and name (e.g. BCS304 Data Structures)",
  "abstained": false,
  "marks": 2,
  "estimated_marks_distribution": [
    { "section": "Section title", "marks": 1 }
  ],
  "is_official_marking_scheme": false,
  "steps": [
    {
      "step": 1,
      "title": "Step title",
      "explanation": "Detailed explanation with source citations",
      "equation_or_code": "Optional math equation ($$...$$) or code snippet"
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

/**
 * Infer target VTU examination marks from student question text and/or selector.
 * Heuristic priority:
 * 1. Explicit request in question text (e.g. "for 8 marks", "5m question", "2 marks")
 * 2. Explicit selector from UI (if not 'auto')
 * 3. Bloom's Taxonomy & VTU exam verbs (Define -> 2m, Differentiate -> 5m, Derive/Architecture -> 8m, Full -> 10m)
 */
export function inferMarksFromQuestion(
  question: string,
  explicitMarks?: 'auto' | 2 | 5 | 8 | 10
): { targetMarks: 2 | 5 | 8 | 10; isExplicitInQuestion: boolean } {
  const q = question.toLowerCase();

  // 1. Explicit in question text
  if (/\b(?:for\s*)?2\s*(?:marks?|pts?|points?)\b/i.test(q) || /\b2m\b/i.test(q)) {
    return { targetMarks: 2, isExplicitInQuestion: true };
  }
  if (/\b(?:for\s*)?5\s*(?:marks?|pts?|points?)\b/i.test(q) || /\b5m\b/i.test(q)) {
    return { targetMarks: 5, isExplicitInQuestion: true };
  }
  if (/\b(?:for\s*)?8\s*(?:marks?|pts?|points?)\b/i.test(q) || /\b8m\b/i.test(q)) {
    return { targetMarks: 8, isExplicitInQuestion: true };
  }
  if (/\b(?:for\s*)?10\s*(?:marks?|pts?|points?)\b/i.test(q) || /\b10m\b/i.test(q)) {
    return { targetMarks: 10, isExplicitInQuestion: true };
  }

  // 2. Explicit selector passed from UI
  if (explicitMarks && explicitMarks !== 'auto') {
    return { targetMarks: explicitMarks, isExplicitInQuestion: false };
  }

  // 3. Bloom's Taxonomy & VTU exam verbs
  if (/^(?:define|state|what is meant by|give the definition of|list out|write the formula for|what is\s+[a-z0-9\s]{2,25}\??$)/i.test(q.trim())) {
    return { targetMarks: 2, isExplicitInQuestion: false };
  }
  if (/\b(?:differentiate|distinguish|compare|write short notes?|write a note on|advantages and disadvantages|properties of|features of|briefly explain)\b/i.test(q)) {
    return { targetMarks: 5, isExplicitInQuestion: false };
  }
  if (/\b(?:derive|derivation|step by step proof|prove that|with a neat diagram|architecture|seven layers|working principle of|construct dfa|construct nfa|turing machine)\b/i.test(q)) {
    return { targetMarks: 8, isExplicitInQuestion: false };
  }
  if (/\b(?:comprehensive|complete analysis|detailed design|full derivation|end to end)\b/i.test(q)) {
    return { targetMarks: 10, isExplicitInQuestion: false };
  }

  // Default to 5 marks for standard college engineering questions
  return { targetMarks: 5, isExplicitInQuestion: false };
}

/**
 * Robust JSON sanitizer that handles unescaped LaTeX math backslashes (e.g. \{, \}, \mathcal, \alpha)
 * and literal unescaped control characters inside JSON strings returned by LLMs.
 */
function sanitizeJsonWithLatex(str: string): string {
  let result = '';
  let inString = false;
  let i = 0;
  while (i < str.length) {
    const char = str[i];
    if (char === '"' && (i === 0 || str[i - 1] !== '\\' || (i >= 2 && str[i - 2] === '\\' && str[i - 1] === '\\'))) {
      inString = !inString;
      result += char;
      i++;
      continue;
    }

    if (inString && char === '\\') {
      const nextChar = str[i + 1];
      if (nextChar === undefined) {
        result += '\\\\';
        i++;
        break;
      }
      // Check if it's a valid JSON escape: ", \, /, b, f, n, r, t, or uXXXX
      if (['"', '\\', '/', 'b', 'f', 'n', 'r', 't'].includes(nextChar)) {
        result += char + nextChar;
        i += 2;
        continue;
      }
      if (nextChar === 'u' && /^[0-9a-fA-F]{4}$/.test(str.slice(i + 2, i + 6))) {
        result += str.slice(i, i + 6);
        i += 6;
        continue;
      }
      // Invalid JSON escape (e.g. \{, \}, \mathcal, \alpha, \frac, \int) -> escape the backslash!
      result += '\\\\';
      i++;
      continue;
    }

    // Literal unescaped newlines or tabs inside JSON strings
    if (inString && (char === '\n' || char === '\r')) {
      result += char === '\n' ? '\\n' : '';
      i++;
      continue;
    }
    if (inString && char === '\t') {
      result += '\\t';
      i++;
      continue;
    }

    result += char;
    i++;
  }
  return result;
}

export function parseTutorResponse(responseText: string, question: string): SolveResponse & {
  abstained?: boolean;
  marks?: 'auto' | 2 | 5 | 8 | 10;
  estimated_marks_distribution?: { section: string; marks: number }[];
  is_official_marking_scheme?: boolean;
} {
  let cleaned = responseText.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```[a-z]*\s*\n?/i, '').replace(/\n?```\s*$/, '').trim();
  }

  cleaned = sanitizeJsonWithLatex(cleaned);

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    // Extract outermost JSON object if model enclosed in conversational text
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
      try {
        parsed = JSON.parse(cleaned.substring(firstBrace, lastBrace + 1));
      } catch {
        throw new Error('Gemini returned an invalid structured response.');
      }
    } else {
      throw new Error('Gemini returned an invalid structured response.');
    }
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

  // Parse marks & estimated distribution
  let marksValue: 'auto' | 2 | 5 | 8 | 10 | undefined = undefined;
  if (typeof parsed.marks === 'number' && [2, 5, 8, 10].includes(parsed.marks)) {
    marksValue = parsed.marks as 2 | 5 | 8 | 10;
  }

  let estimatedDist: { section: string; marks: number }[] | undefined = undefined;
  if (Array.isArray(parsed.estimated_marks_distribution) && parsed.estimated_marks_distribution.length > 0) {
    estimatedDist = parsed.estimated_marks_distribution
      .filter((item: any) => isRecord(item) && typeof item.section === 'string' && typeof item.marks === 'number')
      .map((item: any) => ({
        section: String(item.section).trim(),
        marks: Number(item.marks),
      }));
  }

  const isOfficial = parsed.is_official_marking_scheme === true;

  const learningResponse: LearningSolveResponse & {
    abstained?: boolean;
    marks?: 'auto' | 2 | 5 | 8 | 10;
    estimated_marks_distribution?: { section: string; marks: number }[];
    is_official_marking_scheme?: boolean;
  } = {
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
    marks: marksValue,
    estimated_marks_distribution: estimatedDist,
    is_official_marking_scheme: isOfficial,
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
  marks?: 'auto' | 2 | 5 | 8 | 10;
}

export type SolveResultWithMeta = SolveResponse & {
  grounded: boolean;
  abstained: boolean;
  citations?: SourceCitation[];
  fallback_used?: boolean;
  note?: string;
  model_used?: string;
  target_marks?: 2 | 5 | 8 | 10;
  estimated_marks_distribution?: { section: string; marks: number }[];
  is_official_marking_scheme?: boolean;
  duration_ms?: number;
};

function isRetryableError(err: unknown): boolean {
  if (err instanceof Error) {
    const msg = err.message.toLowerCase();
    // Daily quota exhaustion cannot be resolved by immediate backoff — fall back immediately to avoid wasting time
    if (msg.includes('per day limit exceeded') || msg.includes('quota exceeded for metric') || msg.includes('daily limit')) {
      return false;
    }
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
  timeoutMs = 30_000,
  maxOutputTokens = 2500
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
        maxOutputTokens,
        temperature: isGrounded ? 0.1 : 0.25,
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

  // Infer target marks from question and/or explicit option
  const requestedMarks = input.marks || options.marks;
  const { targetMarks, isExplicitInQuestion } = inferMarksFromQuestion(question, requestedMarks);

  // Adaptive token limit for latency optimization: 2m answers return much faster
  const maxOutputTokens = targetMarks === 2 ? 800 : targetMarks === 5 ? 1600 : targetMarks === 8 ? 2600 : 3600;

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
  prompt += `\n\n[VTU Examination Directive: Target ${targetMarks} Marks (${isExplicitInQuestion ? 'explicitly requested in message' : 'selected mode'}). Structure the depth, steps, and estimated_marks_distribution accordingly.]`;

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
      responseText = await executeGeminiCall(ai, primaryModel, prompt, systemInstruction, isGrounded, 30_000, maxOutputTokens);
      usedModel = primaryModel;
      break;
    } catch (err) {
      primaryError = err;
      retriesCount++;
      if (isRetryableError(err) && attempt < MAX_PRIMARY_RETRIES) {
        console.warn(`[Tutor] Primary model ${primaryModel} attempt ${attempt} failed: ${(err as Error)?.message || err}. Backing off…`);
        await sleepWithJitter(1000, attempt);
      } else {
        break;
      }
    }
  }

  // 2. If primary failed after retries, engage fallback model for this single request
  if (!responseText) {
    console.warn(`[Tutor] Primary model ${primaryModel} failed. Engaging fallback model: ${fallbackModel}.`);
    const MAX_FALLBACK_ATTEMPTS = 2;
    for (let fbAttempt = 1; fbAttempt <= MAX_FALLBACK_ATTEMPTS; fbAttempt++) {
      try {
        responseText = await executeGeminiCall(ai, fallbackModel, prompt, systemInstruction, isGrounded, 30_000, maxOutputTokens);
        usedModel = fallbackModel;
        fallbackUsed = true;
        break;
      } catch (fallbackErr) {
        if (fbAttempt < MAX_FALLBACK_ATTEMPTS && isRetryableError(fallbackErr)) {
          console.warn(`[Tutor] Fallback model ${fallbackModel} attempt ${fbAttempt} hit rate limit. Waiting 2.5s…`);
          await new Promise((resolve) => setTimeout(resolve, 2500));
        } else {
          console.error('[Tutor] Both primary and fallback models failed:', fallbackErr);
          const isRateOrBusy = isRetryableError(primaryError) || isRetryableError(fallbackErr);
          if (isRateOrBusy) {
            throw new Error('The AI tutor is currently busy handling high demand. Please try again shortly.');
          }
          throw new Error('The AI service is temporarily unavailable. Please try again shortly.');
        }
      }
    }
  }

  const durationMs = Date.now() - startTime;

  // 3. Server-side execution telemetry (strictly anonymised — NO student PII logged)
  console.log('[Tutor Execution Log]', JSON.stringify({
    model_used: usedModel,
    primary_model: primaryModel,
    fallback_used: fallbackUsed,
    retries_count: retriesCount,
    duration_ms: durationMs,
    target_marks: targetMarks,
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
    target_marks: targetMarks,
    estimated_marks_distribution: (parsed as any).estimated_marks_distribution,
    is_official_marking_scheme: (parsed as any).is_official_marking_scheme ?? false,
    duration_ms: durationMs,
  };
}
