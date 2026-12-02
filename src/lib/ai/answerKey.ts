/**
 * Model Answer-Key System Prompt, Structured Schema, Mark Reconciliation,
 * Diagram Rules (Inline SVG only), and Fast/Strong Model Selection.
 */

import { normalizePlainSymbols, normalizeSymbols } from '@/lib/symbols';

export const MODEL_ANSWER_KEY_SYSTEM_PROMPT = `You are a senior university professor writing a MODEL ANSWER KEY for engineering exams. For every question:
- Answer point-to-point (short bullets, numbered steps, bold keywords), never long paragraphs.
- Flow: definition/intro -> labeled diagram (if the question needs one) -> point-wise explanation -> advantages/disadvantages/example/comparison table where relevant.
- Match depth to marks: roughly one point or one diagram element per mark.
- Show a RED mark-wise breakup after each part, like '………….2mk'. Marks must add up EXACTLY to the question's marks, with a 'Total = X M' line. Do NOT repeat the mark label inside the heading text.
- 'Compare/Differentiate' -> table with at least 5-6 points.
- 'Solve/Numerical' -> every step: given, formula, substitution, working, final answer, verification.
- 'Explain with diagram', protocols, FSMs, architectures, flowcharts, circuits, algorithms -> a diagram is MANDATORY.
- Use simple exam-appropriate language and standard textbook terminology.
- If unsure about a fact, say so instead of guessing.

SYMBOL & NOTATION RULES (CRITICAL):
- Never output raw LaTeX commands (like \\Sigma, \\delta, \\epsilon, \\alpha, \\rightarrow, \\in, \\cup, \\emptyset) in diagram labels or plain text.
- Write the real Unicode symbols directly: Σ δ ε λ α β γ π μ θ ∅ ∈ ∉ ∪ ∩ ⊆ → ← ⇒ ⇔ ≤ ≥ ≠ ≈ ∞ ∑ ∏ √ ∀ ∃ ¬ ∧ ∨ ⊕, subscripts q₀ q₁ x₂, superscripts 2ⁿ a⁺ a*, primes F′ Q′ δ′.
- Use LaTeX ($...$) ONLY for long mathematical equations in normal text, never inside SVG or Mermaid.

DIAGRAM RULES (MANDATORY INLINE SVG ONLY):
- Whenever a question asks for a diagram, or a diagram would clearly help, DRAW it as clean inline SVG. Never write "diagram not shown".
- Diagrams must be technically correct, fully labeled, with directional arrows, a figure number (e.g. "Fig 1.1") and a caption.
- Colors: light blue boxes (#E6F4FF), dark blue borders (#1B2A5C), teal accents (#00A3A3), and red (#D00000) ONLY for mark annotations.
- Size boxes generously so text NEVER overflows outside its box (width >= text.length * 8 + 28).
- Every <svg> MUST include a clear viewBox (e.g. viewBox="0 0 680 280"), width="100%", font-family="Outfit, Noto Sans Math, STIX Two Math, Cambria Math, sans-serif", crisp readable <text> labels, no overlapping text, and self-contained <defs><marker id="arrow".../></defs> when drawing arrows.

STRUCTURED OUTPUT FORMAT:
Return ONLY valid JSON matching this exact shape:
{
  "subject": "Subject name or domain",
  "topic": "Short topic title",
  "total_marks": 8,
  "question_type": "theory | comparison | numerical | diagram",
  "answer_blocks": [
    {
      "id": "b1",
      "kind": "definition | points | table | numerical | callout",
      "heading": "Section heading",
      "content": "Concise point or formula/callout text (use **bold** keywords and KaTeX $...$ or $$...$$)",
      "bullets": ["**Keyword**: concise point"],
      "table": {
        "headers": ["Parameter", "Option A", "Option B"],
        "rows": [["Row 1", "Val A", "Val B"]]
      },
      "numerical": {
        "given": ["x = 5"],
        "formula": "$$y = mx + c$$",
        "substitution": "y = 2(5) + 1",
        "working": ["y = 10 + 1 = 11"],
        "final_answer": "y = 11",
        "verification": "Check: (11 - 1) / 2 = 5 (matches given x)"
      },
      "mark_label": "………….2mk",
      "marks": 2
    }
  ],
  "diagrams": [
    {
      "figure_number": "Fig 1.1",
      "caption": "Labeled diagram caption",
      "mark_label": "………….2mk",
      "marks": 2,
      "svg": "<svg viewBox=\\"0 0 640 240\\" xmlns=\\"http://www.w3.org/2000/svg\\">...</svg>"
    }
  ],
  "marks": [
    { "part": "Definition & Intro", "marks": 2 },
    { "part": "Labeled Diagram", "marks": 2 },
    { "part": "Point-wise Explanation", "marks": 4 }
  ],
  "total_line": "Total = 8 M"
}`;

export interface AnswerKeyBlock {
  id: string;
  kind: 'definition' | 'points' | 'table' | 'numerical' | 'callout';
  heading: string;
  content?: string;
  bullets?: string[];
  table?: { headers: string[]; rows: string[][] };
  numerical?: {
    given: string[];
    formula: string;
    substitution: string;
    working: string[];
    final_answer: string;
    verification: string;
  };
  mark_label: string;
  marks: number;
}

export interface AnswerKeyDiagram {
  figure_number: string;
  caption: string;
  mark_label?: string;
  marks?: number;
  svg: string;
}

export interface AnswerKeyMarkItem {
  part: string;
  marks: number;
}

export interface StructuredAnswerKey {
  subject: string;
  topic: string;
  total_marks: number;
  question_type: 'theory' | 'comparison' | 'numerical' | 'diagram';
  answer_blocks: AnswerKeyBlock[];
  diagrams: AnswerKeyDiagram[];
  marks: AnswerKeyMarkItem[];
  total_line: string;
}

/**
 * Determine whether a question needs a stronger model (numericals, 6M-10M, diagrams)
 * or a fast model (short 2M-5M theory/definitions).
 */
export function selectModelTier(question: string, targetMarks: number): {
  tier: 'fast' | 'strong';
  geminiModel: string;
  groqModel: string;
  needsDiagram: boolean;
} {
  const q = question.toLowerCase();
  const needsDiagram =
    /\b(diagram|draw|sketch|architecture|fsm|automata|dfa|nfa|flowchart|circuit|protocol|handshake|topology|osi|tcp|pipeline|tree|graph|avl|algorithm|block\s+diagram|state\s+machine|timing)\b/i.test(q);
  const isNumerical =
    /\b(solve|calculate|compute|find|numerical|derive|prove|convert|minimize|evaluate|eigen|integral|laplace)\b/i.test(q);

  const strong = targetMarks >= 6 || needsDiagram || isNumerical;
  return {
    tier: strong ? 'strong' : 'fast',
    geminiModel: strong
      ? process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite'
      : 'gemini-3.1-flash-lite-preview',
    groqModel: strong
      ? process.env.GROQ_MODEL || 'openai/gpt-oss-120b'
      : 'openai/gpt-oss-20b',
    needsDiagram,
  };
}

/**
 * Sanitize inline SVG markup, normalize all <text> labels to real Unicode symbols,
 * enforce Unicode math font stack, and prevent box text overflow.
 */
export function sanitizeSvgMarkup(rawSvg: string): string {
  if (!rawSvg || typeof rawSvg !== 'string') return '';
  const match = rawSvg.match(/<svg[\s\S]*?<\/svg>/i);
  if (!match) return '';

  let svg = match[0]
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(['"]).*?\1/gi, '')
    .replace(/javascript:/gi, '');

  // Ensure Unicode math font fallback is present on <svg>
  if (!/font-family=/i.test(svg.slice(0, svg.indexOf('>') + 1))) {
    svg = svg.replace(
      /<svg\b/i,
      '<svg font-family="Outfit, \'Noto Sans Math\', \'STIX Two Math\', \'Cambria Math\', \'Segoe UI Symbol\', sans-serif"'
    );
  }

  // Normalize all <text> and <tspan> labels to real Unicode symbols (never raw LaTeX)
  svg = svg.replace(/(<text\b[^>]*>)([\s\S]*?)(<\/text>)/gi, (_, open: string, inner: string, close: string) => {
    const cleanInner = inner.replace(/<tspan\b[^>]*>[\s\S]*?<\/tspan>/gi, (ts) =>
      ts.replace(/(<tspan\b[^>]*>)([\s\S]*?)(<\/tspan>)/i, (__, to, ti, tc) => `${to}${normalizePlainSymbols(ti)}${tc}`)
    );
    if (cleanInner === inner) {
      return `${open}${normalizePlainSymbols(inner)}${close}`;
    }
    return `${open}${cleanInner}${close}`;
  });

  // Expand narrow <rect> boxes if their width is smaller than 120 when containing labels, or ensure responsive viewBox
  svg = svg.replace(/<rect\b([^>]*?)width="(\d+(?:\.\d+)?)"([^>]*?)>/gi, (full, pre, wStr, post) => {
    const w = parseFloat(wStr);
    if (!Number.isNaN(w) && w > 24 && w < 105 && !/marker|arrow|dot/i.test(pre + post)) {
      return `<rect${pre}width="120"${post}>`;
    }
    return full;
  });

  return svg;
}

/**
 * Build a clean labeled vector SVG diagram from answer blocks if the LLM omits diagrams[]
 * on a diagram-required question, guaranteeing a valid diagram is always rendered.
 */
function buildStructuredFallbackSvg(
  topic: string,
  blocks: AnswerKeyBlock[],
  figureNumber = 'Fig 1.1'
): AnswerKeyDiagram {
  const labels = blocks
    .slice(0, 4)
    .map((b, i) => (b.heading || `Stage ${i + 1}`).slice(0, 22));
  while (labels.length < 3) {
    labels.push(`Step ${labels.length + 1}`);
  }
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const boxW = 136;
  const gap = 36;
  const startX = 24;
  const width = startX * 2 + labels.length * boxW + (labels.length - 1) * gap;

  const nodes = labels
    .map((lbl, idx) => {
      const x = startX + idx * (boxW + gap);
      const arrow =
        idx < labels.length - 1
          ? `<line x1="${x + boxW}" y1="88" x2="${x + boxW + gap - 4}" y2="88" stroke="#1B2A5C" stroke-width="2" marker-end="url(#tutoArrow)" />`
          : '';
      return `<rect x="${x}" y="54" width="${boxW}" height="68" rx="6" fill="#E6F4FF" stroke="#1B2A5C" stroke-width="2" />
        <text x="${x + boxW / 2}" y="92" text-anchor="middle" font-family="Outfit, sans-serif" font-size="12" font-weight="600" fill="#1B2A5C">${esc(lbl)}</text>
        ${arrow}`;
    })
    .join('\n');

  const svg = `<svg viewBox="0 0 ${width} 175" width="100%" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <marker id="tutoArrow" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto">
        <path d="M0,0 L0,6 L9,3 z" fill="#1B2A5C" />
      </marker>
    </defs>
    <text x="${width / 2}" y="26" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-size="14" font-weight="700" fill="#1B2A5C">${esc(topic.slice(0, 48))}</text>
    ${nodes}
  </svg>`;

  return {
    figure_number: figureNumber,
    caption: `${topic} — Flow & Architecture Diagram`,
    svg,
  };
}

/**
 * Guarantee mark-wise breakup sums EXACTLY to targetMarks and normalize blocks/diagrams.
 */
function stripTrailingMarkLabel(text: string): string {
  return text
    .replace(/\s*\([….\s]*\d+\s*(?:mk|marks?|m)\)\s*$/i, '')
    .replace(/\s*[….\-]{2,}\s*\d+\s*(?:mk|marks?|m)\s*$/i, '')
    .trim();
}

export function normalizeAndVerifyAnswerKey(
  raw: any,
  targetMarks: number,
  fallbackTopic: string,
  needsDiagram: boolean = false
): StructuredAnswerKey {
  const total = Math.max(1, Number(raw?.total_marks) || targetMarks || 5);

  const blocks: AnswerKeyBlock[] = Array.isArray(raw?.answer_blocks)
    ? raw.answer_blocks.map((b: any, i: number) => {
        const m = Math.max(0, Number(b?.marks) || 0);
        return {
          id: String(b?.id || `b${i + 1}`),
          kind: ['definition', 'points', 'table', 'numerical', 'callout'].includes(b?.kind)
            ? b.kind
            : 'points',
          heading: normalizePlainSymbols(stripTrailingMarkLabel(String(b?.heading || `Part ${i + 1}`))),
          content: b?.content ? normalizeSymbols(String(b.content)) : undefined,
          bullets: Array.isArray(b?.bullets) ? b.bullets.map((x: any) => normalizeSymbols(String(x))) : undefined,
          table:
            b?.table && Array.isArray(b.table.headers) && Array.isArray(b.table.rows)
              ? {
                  headers: b.table.headers.map((h: any) => normalizePlainSymbols(String(h))),
                  rows: b.table.rows.map((r: any) =>
                    Array.isArray(r)
                      ? r.map((c: any) => {
                          const s = String(c);
                          return s.length <= 90 && !/=/.test(s) ? normalizePlainSymbols(s) : normalizeSymbols(s);
                        })
                      : [normalizePlainSymbols(String(r))]
                  ),
                }
              : undefined,
          numerical: b?.numerical
            ? {
                given: Array.isArray(b.numerical.given) ? b.numerical.given.map((g: any) => normalizeSymbols(String(g))) : [],
                formula: normalizeSymbols(String(b.numerical.formula || '')),
                substitution: normalizeSymbols(String(b.numerical.substitution || '')),
                working: Array.isArray(b.numerical.working) ? b.numerical.working.map((w: any) => normalizeSymbols(String(w))) : [],
                final_answer: normalizeSymbols(String(b.numerical.final_answer || '')),
                verification: normalizeSymbols(String(b.numerical.verification || '')),
              }
            : undefined,
          marks: m,
          mark_label: m > 0 ? `………….${m}mk` : b?.mark_label ? normalizePlainSymbols(String(b.mark_label)) : '',
        };
      })
    : [];

  const diagrams: AnswerKeyDiagram[] = Array.isArray(raw?.diagrams)
    ? raw.diagrams
        .map((d: any, idx: number) => {
          const cleanSvg = sanitizeSvgMarkup(String(d?.svg || ''));
          if (!cleanSvg) return null;
          const m = Math.max(0, Number(d?.marks) || 0);
          return {
            figure_number: normalizePlainSymbols(String(d?.figure_number || `Fig ${idx + 1}.1`)),
            caption: normalizePlainSymbols(stripTrailingMarkLabel(String(d?.caption || 'Labeled Technical Diagram'))),
            marks: m,
            mark_label: m > 0 ? `………….${m}mk` : d?.mark_label ? normalizePlainSymbols(String(d.mark_label)) : undefined,
            svg: cleanSvg,
          };
        })
        .filter(Boolean) as AnswerKeyDiagram[]
    : [];

  if (diagrams.length === 0 && needsDiagram) {
    diagrams.push(buildStructuredFallbackSvg(String(raw?.topic || fallbackTopic || 'Concept'), blocks));
  }

  // Reconcile marks[] so they ALWAYS add up to `total`
  let marks: AnswerKeyMarkItem[] = Array.isArray(raw?.marks)
    ? raw.marks
        .map((m: any) => ({
          part: String(m?.part || 'Section'),
          marks: Math.max(0, Number(m?.marks) || 0),
        }))
        .filter((m: AnswerKeyMarkItem) => m.marks > 0)
    : [];

  if (marks.length === 0) {
    marks = [
      ...blocks
        .filter((b) => b.marks > 0)
        .map((b) => ({ part: b.heading, marks: b.marks })),
      ...diagrams
        .filter((d) => (d.marks || 0) > 0)
        .map((d) => ({ part: `${d.figure_number}: ${d.caption}`, marks: d.marks || 0 })),
    ];
  }
  if (marks.length === 0) {
    marks = [{ part: 'Complete Answer', marks: total }];
  }

  const currentSum = marks.reduce((acc, item) => acc + item.marks, 0);
  if (currentSum !== total && marks.length > 0) {
    const diff = total - currentSum;
    const lastIdx = marks.length - 1;
    marks[lastIdx] = {
      ...marks[lastIdx],
      marks: Math.max(1, marks[lastIdx].marks + diff),
    };
  }

  return {
    subject: String(raw?.subject || 'Engineering'),
    topic: String(raw?.topic || fallbackTopic || 'Model Answer Key'),
    total_marks: total,
    question_type: ['theory', 'comparison', 'numerical', 'diagram'].includes(raw?.question_type)
      ? raw.question_type
      : diagrams.length > 0
      ? 'diagram'
      : 'theory',
    answer_blocks: blocks,
    diagrams,
    marks,
    total_line: `Total = ${total} M`,
  };
}
