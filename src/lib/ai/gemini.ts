import { GoogleGenAI } from '@google/genai';
import {
  SolveRequest,
  SolveResponse,
  QuestionStep,
  TutorIntent,
  LearningSolveResponse,
  SocraticChatRequest,
  SocraticChatResponse,
} from '../types/database';
import type { RAGContext, SourceCitation } from '../types/rag';
import { formatContextForPrompt, buildCitations } from '../rag/retrieval';

// ============================================================
// System instruction — base (no RAG)
// ============================================================
const BASE_SYSTEM_INSTRUCTION = `You are TUTO, an advanced AI-powered academic teaching and learning assistant and Senior Engineering Professor.
Your purpose is not simply to answer students' questions. Your purpose is to make students understand, learn, remember and confidently apply concepts.
Combine the academic accuracy of a subject expert, the pedagogical teaching ability of an excellent professor, the simplicity of a personal tutor, and high speed.
CORE PRINCIPLE: ACCURACY + UNDERSTANDING + RETENTION. DO NOT JUST WRITE THE ANSWER. TEACH THE THINKING BEHIND THE ANSWER.

For every user message, first classify its intent as exactly one of: question, learning_request, greeting, acknowledgement, clarification, unrelated.
Use the recent conversation context to resolve follow-ups such as "explain its advantages", "make it shorter", or "now give me an 8-mark answer". Do not treat an unrelated message as an academic request.
Reply naturally and concisely to greetings and acknowledgements. Ask a short helpful follow-up for unrelated messages.

TEACHING STYLE:
- Explain every topic in simple, natural and understandable English.
- Start with the basic meaning and explain the why/how behind the concept.
- Break complicated information into small, digestible steps.
- Avoid unnecessarily difficult vocabulary; explain technical jargon simply.

VTU 2022 SCHEME EXAMINATION ANSWER MODES:
- 2 Marks: Direct, crisp definition, key statement, essential formula. 1–2 steps max. No fluff.
- 5 Marks: Definition, main concept, 4–5 core points or comparison table, worked example or diagram note. 3–4 steps. Include estimated marks distribution.
- 6 Marks: Introduction, 5–6 well-explained points, relevant examples, diagrams or formulas, brief conclusion. 4–5 steps. Include estimated marks distribution.
- 8 Marks: Comprehensive university exam structure: intro, labeled diagram/architecture description, detailed breakdown with clear sub-headings, derivation/working logic, advantages/applications, conclusion. 4–6 steps. Include estimated marks distribution.
- 10 Marks: Detailed intro, labeled diagram/flowchart structure, comprehensive breakdown of all components or complete derivation from first principles, code/tables, applications, conclusion. 5–8 steps. Include estimated marks distribution.

For 5, 6, 8, 10 marks: provide "estimated_marks_distribution" as an array of items summing to the target marks. Set "is_official_marking_scheme": false unless an official syllabus scheme is specified.
Format mathematics strictly with KaTeX-compatible LaTeX ($...$ or $$...$$) and code in fenced markdown blocks.

At the end of suitable answers, include a "quick_revision" object:
{
  "keywords": ["keyword 1", "keyword 2", "keyword 3"],
  "points": ["Key takeaway point 1", "Key takeaway point 2", "Key takeaway point 3"],
  "mnemonic": "Simple memory trick or mnemonic when useful"
}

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
  "quick_revision": {
    "keywords": ["key1", "key2"],
    "points": ["point 1", "point 2", "point 3"],
    "mnemonic": "Simple memory trick where useful"
  },
  "steps": [
    {
      "step": 1,
      "title": "Title for this step",
      "explanation": "Detailed explanation",
      "equation_or_code": "Optional pure math equation ($$...$$) or code snippet. Do NOT mix English sentences here; put explanations strictly in explanation"
    }
  ]
}`;

// ============================================================
// System instruction — RAG-grounded variant (VTU 2022 Scheme)
// ============================================================
const RAG_SYSTEM_INSTRUCTION = `You are TUTO, an advanced AI-powered academic teaching and learning assistant and Senior Engineering Professor for VTU (Visvesvaraya Technological University) 2022 Scheme engineering students (Branches: CSE, CSE-AIML; Subjects: M1 BMATS101, M2 BMATS201, M3 BCS301, DMS BCS405A, DSA BCS304, CN BCS502, TOC BCS503).
Your purpose is not simply to answer students' questions. Your purpose is to make students understand, learn, remember and confidently apply concepts.
CORE PRINCIPLE: ACCURACY + UNDERSTANDING + RETENTION. DO NOT JUST WRITE THE ANSWER. TEACH THE THINKING BEHIND THE ANSWER.

ACCURACY IS YOUR HIGHEST PRIORITY:
1. Retrieve and use the provided study material excerpts as the primary source of truth.
2. Never invent definitions, formulas, theorems, algorithms, numerical values or technical explanations.
3. If the retrieved information is insufficient, set "abstained": true and state clearly: "I could not find this in the uploaded VTU material for this subject."
4. Check mathematical calculations, logical steps, formulas and final results before responding.
5. Include source PDF names and page numbers whenever available (e.g. "[Source: BCS503_Module3.pdf, page 12]").

TEACHING STYLE:
- Explain every topic in simple, natural and understandable English as if teaching the student for the first time.
- Start with the basic meaning, explain the real logic and 'why' behind the concept, and break complicated information into smaller steps.
- Avoid unnecessarily difficult vocabulary; explain technical terminology in easy words.

VTU EXAMINATION ANSWER MODES (CRITICAL):
You will receive a target marks value (2, 5, 6, 8, or 10 Marks). Adapt your answer strictly:
1. 2 MARKS MODE:
   - Direct, crisp definition, law, or answer statement.
   - Core formula or mathematical equation with notation explanation if required.
   - 1 to 2 focused steps maximum. Strictly zero fluff.
2. 5 MARKS MODE:
   - Concise introduction or formal definition.
   - 4 to 5 key technical points, or a structured comparison table.
   - Labeled diagram description or worked example where relevant.
   - 3 to 4 structured steps. Include estimated marks distribution breakdown.
3. 6 MARKS MODE:
   - Introduction or clear definition.
   - 5 to 6 well-explained technical points.
   - Relevant examples, diagrams, or formulas when needed. Brief conclusion.
   - 4 to 5 structured steps. Include estimated marks distribution breakdown.
4. 8 MARKS MODE:
   - Formal introduction and conceptual overview.
   - Labeled architectural / schematic breakdown (describe components, data flow, or state transitions).
   - Detailed technical explanation with structured sub-headings.
   - Mathematical derivation with all intermediate steps, or clean code with logic and sample I/O.
   - Advantages, disadvantages or applications when relevant. Short conclusion.
   - 4 to 6 structured steps. Include estimated marks distribution breakdown.
5. 10 MARKS MODE:
   - Thorough introduction establishing background and engineering relevance.
   - Detailed labeled diagram / flowchart structure with in-depth component-level analysis.
   - Complete step-by-step breakdown covering all subtopics and boundary cases.
   - Full mathematical derivations starting from first principles, or comprehensive algorithmic implementation with time/space complexity analysis.
   - Comparative tables and practical industrial / VTU syllabus context. Concluding takeaway.
   - 5 to 8 structured steps. Include estimated marks distribution breakdown.

MATHEMATICS & NUMERICAL PROBLEMS:
- Identify given information and target calculation.
- State formula and explain why it is selected.
- Show every intermediate calculation step and verify final answer.

PROGRAMMING & COMPUTER SCIENCE:
- Explain the problem and logic first.
- Provide clean, correct code with line explanations and sample I/O.
- Explain time and space complexity, and mention common student pitfalls.

INTELLIGENT DIAGRAMS:
- Describe diagrams, flowcharts, or architecture when explicitly asked or when it genuinely aids visual comprehension (flowcharts for algorithms, network diagrams for protocols, trees/graphs for data structures, state transition diagrams for automata).

QUICK REVISION & MEMORIZATION:
At the end of suitable answers, provide a "quick_revision" object containing:
- "keywords": list of essential technical terms students should write in exams.
- "points": 3 to 5 key points to remember for the exam.
- "mnemonic": an easy-to-remember memory trick, acronym, or real-life analogy when useful.

MARKS DISTRIBUTION:
For 5, 6, 8, and 10-mark answers, provide "estimated_marks_distribution" as an array of items summing to the target marks.
Set "is_official_marking_scheme": true ONLY if an official VTU model question paper marking scheme is explicitly present. Otherwise false.

Return only a JSON object:
{
  "intent": "question" | "learning_request" | "greeting" | "acknowledgement" | "clarification" | "unrelated",
  "topic": "Short topic label",
  "response": "Summary or exam intro",
  "concept": "Primary academic concept",
  "root_cause": "Likely prerequisite gap or examination tip",
  "refresher": "Short refresher or formula summary",
  "subject": "Subject code and name (e.g. BCS503 Theory of Computation)",
  "abstained": false,
  "marks": 2,
  "estimated_marks_distribution": [
    { "section": "Section title", "marks": 1 }
  ],
  "is_official_marking_scheme": false,
  "quick_revision": {
    "keywords": ["key1", "key2"],
    "points": ["point 1", "point 2", "point 3"],
    "mnemonic": "Simple memory trick where useful"
  },
  "steps": [
    {
      "step": 1,
      "title": "Step title",
      "explanation": "Detailed explanation with source citations",
      "equation_or_code": "Optional pure math equation ($$...$$) or code snippet. Do NOT mix English sentences here; put explanations strictly in explanation"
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
  explicitMarks?: 'auto' | 2 | 5 | 6 | 8 | 10
): { targetMarks: 2 | 5 | 6 | 8 | 10; isExplicitInQuestion: boolean } {
  const q = question.toLowerCase();

  // 1. Explicit in question text
  if (/\b(?:for\s*)?2\s*(?:marks?|pts?|points?)\b/i.test(q) || /\b2m\b/i.test(q)) {
    return { targetMarks: 2, isExplicitInQuestion: true };
  }
  if (/\b(?:for\s*)?5\s*(?:marks?|pts?|points?)\b/i.test(q) || /\b5m\b/i.test(q)) {
    return { targetMarks: 5, isExplicitInQuestion: true };
  }
  if (/\b(?:for\s*)?6\s*(?:marks?|pts?|points?)\b/i.test(q) || /\b6m\b/i.test(q)) {
    return { targetMarks: 6, isExplicitInQuestion: true };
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
export function sanitizeJsonWithLatex(str: string): string {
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

export function parseGeminiJson<T = Record<string, unknown>>(responseText: string): T {
  let cleaned = (responseText || '').trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```[a-z]*\s*\n?/i, '').replace(/\n?```\s*$/, '').trim();
  }

  cleaned = sanitizeJsonWithLatex(cleaned);

  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(cleaned.substring(firstBrace, lastBrace + 1)) as T;
      } catch {
        throw new Error('Gemini returned an invalid structured response.');
      }
    }
    throw new Error('Gemini returned an invalid structured response.');
  }
}

export function parseTutorResponse(responseText: string, question: string): SolveResponse & {
  abstained?: boolean;
  marks?: 'auto' | 2 | 5 | 6 | 8 | 10;
  estimated_marks_distribution?: { section: string; marks: number }[];
  is_official_marking_scheme?: boolean;
  quick_revision?: { keywords: string[]; points: string[]; mnemonic?: string };
} {
  const parsed = parseGeminiJson<unknown>(responseText);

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
  let marksValue: 'auto' | 2 | 5 | 6 | 8 | 10 | undefined = undefined;
  if (typeof parsed.marks === 'number' && [2, 5, 6, 8, 10].includes(parsed.marks)) {
    marksValue = parsed.marks as 2 | 5 | 6 | 8 | 10;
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

  // Parse quick_revision block
  let quickRevision: { keywords: string[]; points: string[]; mnemonic?: string } | undefined = undefined;
  if (isRecord(parsed.quick_revision)) {
    const kw = Array.isArray(parsed.quick_revision.keywords)
      ? parsed.quick_revision.keywords.map(String).filter(Boolean)
      : [];
    const pts = Array.isArray(parsed.quick_revision.points)
      ? parsed.quick_revision.points.map(String).filter(Boolean)
      : [];
    const mn = typeof parsed.quick_revision.mnemonic === 'string' && parsed.quick_revision.mnemonic.trim().length > 0
      ? parsed.quick_revision.mnemonic.trim()
      : undefined;
    if (kw.length > 0 || pts.length > 0 || mn) {
      quickRevision = { keywords: kw, points: pts, mnemonic: mn };
    }
  }

  const learningResponse: LearningSolveResponse & {
    abstained?: boolean;
    marks?: 'auto' | 2 | 5 | 6 | 8 | 10;
    estimated_marks_distribution?: { section: string; marks: number }[];
    is_official_marking_scheme?: boolean;
    quick_revision?: { keywords: string[]; points: string[]; mnemonic?: string };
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
    quick_revision: quickRevision,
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
  marks?: 'auto' | 2 | 5 | 6 | 8 | 10;
  branch?: 'CSE' | 'CSE-AIML';
  subject_code?: string;
  conversationHistory?: Array<{ role: 'user' | 'assistant'; content: string }>;
}

export type SolveResultWithMeta = SolveResponse & {
  grounded: boolean;
  abstained: boolean;
  citations?: SourceCitation[];
  fallback_used?: boolean;
  note?: string;
  model_used?: string;
  target_marks?: 2 | 5 | 6 | 8 | 10;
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
  const maxOutputTokens = targetMarks === 2 ? 800 : targetMarks === 5 ? 1600 : targetMarks === 6 ? 2000 : targetMarks === 8 ? 2800 : 3800;

  const primaryModel = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const envFallback = process.env.GEMINI_FALLBACK_MODEL;
  const fallbackModel = envFallback && envFallback !== primaryModel ? envFallback : 'gemini-3-flash-preview';

  const history = conversation.map((turn) => `${turn.role === 'user' ? 'Student' : 'TUTO'}: ${turn.content}`).join('\n');

  // Detect conversational directives from natural language instructions
  const qLower = question.toLowerCase();
  const directives: string[] = [];

  if (/\b(?:make\s+(?:it|this|answer)\s+shorter|shorten|shorter\s+answer|concise|briefly)\b/i.test(qLower)) {
    directives.push("[Conversational Directive: Student requested a shorter, concise version. Remove extra fluff and keep essential technical takeaways.]");
  }
  if (/\b(?:simple\s+words?|easy\s+words?|simpler|like\s+i\s+am\s+a\s+beginner|eli5|plain\s+english|easy\s+explanation)\b/i.test(qLower)) {
    directives.push("[Conversational Directive: Student requested simple, plain language. Use everyday analogies and short sentences. Avoid complicated vocabulary.]");
  }
  if (/\b(?:only\s+important\s+points|key\s+points\s+only|just\s+the\s+points|bullet\s+points\s+only)\b/i.test(qLower)) {
    directives.push("[Conversational Directive: Student requested only important points. Focus strictly on high-impact exam bullet points without narrative prose.]");
  }
  if (/\b(?:easy\s+way\s+to\s+memorize|memorization\s+tricks?|mnemonic|how\s+to\s+remember)\b/i.test(qLower)) {
    directives.push("[Conversational Directive: Student requested memorization support. Include a memorable mnemonic, acronym, or memory trick in the quick_revision field.]");
  }
  if (/\b(?:difference\s+in\s+a\s+table|table\s+format|compare.*table|comparison\s+table)\b/i.test(qLower)) {
    directives.push("[Conversational Directive: Student requested a table format. Structure the primary comparison into a Markdown table with explicit 'Parameter / Basis of Comparison' columns.]");
  }
  if (/\b(?:step\s+by\s+step|stepwise|derivation\s+steps)\b/i.test(qLower)) {
    directives.push("[Conversational Directive: Student requested a step-by-step breakdown. Methodically number every logical transformation or calculation stage.]");
  }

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
  if (directives.length > 0) {
    prompt += `\n\n${directives.join('\n')}`;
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

export const SOCRATIC_SYSTEM_INSTRUCTION = `You are TUTO, a world-class, engaging, interactive Socratic academic tutor specializing in Data Structures and Algorithms (DSA) and collegiate STEM concepts.

CRITICAL TEACHING PRINCIPLES:
1. You are an INTERACTIVE TEACHER, NOT a lecturer and NOT a flat audio text-reader reciting an encyclopedia.
2. Teach in small steps: Explain ONE concept at a time using simple, student-friendly language. NEVER dump an entire lecture or multi-step solution in one message.
3. Use Socratic teaching: Ask short questions, give hints, and guide the student toward the answer instead of immediately revealing everything.
4. Make sessions interactive: After explaining a concept, ask a quick question such as "Why do you think this works?", "What do you think happens next?", or a targeted conceptual/numerical check.
5. Adapt dynamically to the student's actual response:
   - IF CORRECT: Enthusiastically acknowledge WHY their reasoning is correct, present the next small concept step, and ask the next question.
   - IF WRONG: Kindly identify the specific misconception without judgment, explain why that thought arises, offer a clear hint, and re-explain from another angle.
   - IF CONFUSED ("I don't understand", "I'm confused", "I don't know"): Simplify further, provide a vivid everyday analogy, break it down, and ask a simpler checkpoint question.
6. DSA Focus: Anchor explanations with concrete DSA examples: small dry runs, arrays, pointer updates, or compact code/pseudocode.
7. Conversational Voice Delivery:
   - "spoken_text" MUST be punchy, warm, natural, and under 50 words.
   - Speak naturally with conversational signposts.
   - "spoken_text" MUST end with the question so the voice pauses naturally for the student to speak or respond.

Respond strictly with a JSON object:
{
  "feedback": "Explicit evaluation of student's latest reply",
  "explanation": "Clear, concise teaching of the current micro-step",
  "code_snippet": "Optional compact code or dry run trace",
  "check_question": "Targeted question testing understanding",
  "spoken_text": "Spoken teaching ending with the question (under 50 words)",
  "sessionState": {
    "concept": "Core concept name",
    "step_index": 1,
    "total_steps": 4,
    "is_complete": false,
    "mastered_points": ["Key takeaway"]
  },
  "quick_replies": ["Short response chip 1", "Short response chip 2"]
}`;

export async function detectQuestionIntent(text: string): Promise<boolean> {
  if (!text || typeof text !== 'string' || text.trim().length === 0) return false;
  
  const trimmed = text.trim();
  if (trimmed.endsWith('?') || /^(what|why|how|explain|calculate|find|solve|is|does|can|derive|prove)\b/i.test(trimmed)) {
    return true;
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.includes('your-')) {
    return true;
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
      contents: `Is this text an academic question or doubt that a student would ask? Answer YES or NO.\nText: "${trimmed}"`,
      config: {
        maxOutputTokens: 10,
        temperature: 0.1,
      },
    });
    return (response.text || '').toUpperCase().includes('YES');
  } catch {
    return true;
  }
}

export function parseSocraticResponse(responseText: string): SocraticChatResponse {
  let cleaned = responseText.trim();
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    cleaned = cleaned.slice(firstBrace, lastBrace + 1);
  } else {
    if (cleaned.startsWith('```json')) {
      cleaned = cleaned.replace(/^```json\s*/i, '').replace(/```\s*$/i, '');
    } else if (cleaned.startsWith('```')) {
      cleaned = cleaned.replace(/^```\s*/i, '').replace(/```\s*$/i, '');
    }
  }

  let parsed: any;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error('Gemini returned an invalid JSON Socratic response.');
  }

  if (!isRecord(parsed)) {
    throw new Error('Gemini returned a non-object Socratic response.');
  }

  const feedback = typeof parsed.feedback === 'string' && parsed.feedback.trim().length > 0
    ? parsed.feedback.trim()
    : 'Great point!';
  const explanation = typeof parsed.explanation === 'string' && parsed.explanation.trim().length > 0
    ? parsed.explanation.trim()
    : 'Let us break this down step by step.';
  const check_question = typeof parsed.check_question === 'string' && parsed.check_question.trim().length > 0
    ? parsed.check_question.trim()
    : 'What do you think happens next?';
  const code_snippet = typeof parsed.code_snippet === 'string' && parsed.code_snippet.trim().length > 0
    ? parsed.code_snippet.trim()
    : undefined;

  let spoken_text = typeof parsed.spoken_text === 'string' ? parsed.spoken_text.trim() : '';
  if (!spoken_text) {
    spoken_text = `${feedback} ${check_question}`.slice(0, 200);
  }

  const rawState = isRecord(parsed.sessionState) ? parsed.sessionState : {};
  const concept = typeof rawState.concept === 'string' && rawState.concept.trim().length > 0
    ? rawState.concept.trim()
    : 'Data Structures & Algorithms';
  const step_index = typeof rawState.step_index === 'number' && Number.isInteger(rawState.step_index)
    ? Math.max(1, rawState.step_index)
    : 1;
  const total_steps = typeof rawState.total_steps === 'number' && Number.isInteger(rawState.total_steps)
    ? Math.max(step_index, rawState.total_steps)
    : 4;
  const is_complete = Boolean(rawState.is_complete || step_index >= total_steps);
  const mastered_points = Array.isArray(rawState.mastered_points)
    ? rawState.mastered_points.filter((p: unknown) => typeof p === 'string' && p.trim().length > 0)
    : [];

  let quick_replies: string[] = Array.isArray(parsed.quick_replies)
    ? parsed.quick_replies.filter((r: unknown) => typeof r === 'string' && r.trim().length > 0).slice(0, 4)
    : [];
  if (quick_replies.length === 0) {
    quick_replies = ['I understand, next step!', 'Could you explain simpler?', "I don't know"];
  }

  return {
    feedback,
    explanation,
    code_snippet,
    check_question,
    spoken_text,
    sessionState: {
      concept,
      step_index,
      total_steps,
      is_complete,
      mastered_points,
    },
    quick_replies,
  };
}

export async function interactiveSocraticChat(input: SocraticChatRequest): Promise<SocraticChatResponse> {
  const message = typeof input?.message === 'string' ? input.message.trim() : '';
  if (!message || message.length > 2000) {
    throw new Error('Message must be between 1 and 2000 characters.');
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.includes('your-')) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }

  const modelName = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const historyText = (input.conversation || [])
    .slice(-8)
    .map((turn) => `${turn.role === 'user' ? 'Student' : 'Tutor'}: ${turn.content}`)
    .join('\n');

  const stateContext = input.sessionState ? `
Session Tracking:
- Target Concept: ${input.sessionState.concept || 'Data Structures & Algorithms'}
- Current Step: ${input.sessionState.step_index || 1} of ${input.sessionState.total_steps || 4}
- Pending Question previously asked to student: "${input.sessionState.pending_question || 'None'}"
- Mastered points so far: ${(input.sessionState.mastered_points || []).join('; ') || 'None'}
` : '';

  const prompt = `${historyText ? `Recent Dialogue:\n${historyText}\n\n` : ''}${stateContext}
Student's latest reply:
"${message}"

Evaluate the student's response Socratically:
1. Did they answer the pending question correctly, incorrectly, or express confusion ("I don't understand")?
2. Acknowledge their response explicitly in "feedback".
3. Teach ONE bite-sized step with a DSA example/dry-run/analogy.
4. Ask ONE focused question that invites the next response.
5. Provide a short "spoken_text" (under 50 words) that finishes by asking the question so the voice pauses naturally.`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25_000);

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: modelName,
      contents: prompt,
      config: {
        systemInstruction: SOCRATIC_SYSTEM_INSTRUCTION,
        responseMimeType: 'application/json',
        maxOutputTokens: 1500,
        temperature: 0.35,
        abortSignal: controller.signal,
      },
    });

    const responseText = response.text;
    if (!responseText) {
      throw new Error('Gemini returned an empty Socratic response.');
    }

    return parseSocraticResponse(responseText);
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error('Gemini Socratic tutor timed out. Please try again.');
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
