/**
 * Converts leftover raw LaTeX commands, state subscripts (q0 -> q₀), and primes (F' -> F′)
 * into clean Unicode mathematical symbols.
 * Safe, idempotent, and leaves code blocks untouched.
 */

const LATEX_MAP: Record<string, string> = {
  // Uppercase Greek
  '\\Alpha': 'Α', '\\Beta': 'Β', '\\Gamma': 'Γ', '\\Delta': 'Δ', '\\Epsilon': 'Ε',
  '\\Zeta': 'Ζ', '\\Eta': 'Η', '\\Theta': 'Θ', '\\Iota': 'Ι', '\\Kappa': 'Κ',
  '\\Lambda': 'Λ', '\\Mu': 'Μ', '\\Nu': 'Ν', '\\Xi': 'Ξ', '\\Omicron': 'Ο',
  '\\Pi': 'Π', '\\Rho': 'Ρ', '\\Sigma': 'Σ', '\\Tau': 'Τ', '\\Upsilon': 'Υ',
  '\\Phi': 'Φ', '\\Chi': 'Χ', '\\Psi': 'Ψ', '\\Omega': 'Ω',
  // Lowercase Greek
  '\\alpha': 'α', '\\beta': 'β', '\\gamma': 'γ', '\\delta': 'δ', '\\epsilon': 'ε',
  '\\varepsilon': 'ε', '\\zeta': 'ζ', '\\eta': 'η', '\\theta': 'θ', '\\vartheta': 'ϑ',
  '\\iota': 'ι', '\\kappa': 'κ', '\\lambda': 'λ', '\\mu': 'μ', '\\nu': 'ν',
  '\\xi': 'ξ', '\\omicron': 'ο', '\\pi': 'π', '\\rho': 'ρ', '\\sigma': 'σ',
  '\\varsigma': 'ς', '\\tau': 'τ', '\\upsilon': 'υ', '\\phi': 'φ', '\\varphi': 'φ',
  '\\chi': 'χ', '\\psi': 'ψ', '\\omega': 'ω',
  // Arrows
  '\\leftrightarrow': '↔', '\\Leftrightarrow': '⇔', '\\rightarrow': '→', '\\to': '→',
  '\\leftarrow': '←', '\\Rightarrow': '⇒', '\\Leftarrow': '⇐', '\\mapsto': '↦',
  '\\uparrow': '↑', '\\downarrow': '↓',
  // Sets & Logic
  '\\notin': '∉', '\\in': '∈', '\\subseteq': '⊆', '\\subset': '⊂',
  '\\supseteq': '⊇', '\\supset': '⊃', '\\cup': '∪', '\\cap': '∩',
  '\\emptyset': '∅', '\\varnothing': '∅', '\\forall': '∀', '\\exists': '∃',
  '\\nexists': '∄', '\\neg': '¬', '\\lnot': '¬', '\\land': '∧', '\\wedge': '∧',
  '\\lor': '∨', '\\vee': '∨', '\\oplus': '⊕', '\\otimes': '⊗',
  // Relations & Math operators
  '\\leq': '≤', '\\le': '≤', '\\geq': '≥', '\\ge': '≥', '\\neq': '≠', '\\ne': '≠',
  '\\approx': '≈', '\\equiv': '≡', '\\sim': '∼', '\\propto': '∝',
  '\\infty': '∞', '\\sum': '∑', '\\prod': '∏', '\\sqrt': '√',
  '\\times': '×', '\\cdot': '·', '\\pm': '±', '\\mp': '∓', '\\div': '÷',
  '\\partial': '∂', '\\nabla': '∇', '\\int': '∫', '\\prime': '′',
  '\\dots': '…', '\\ldots': '…', '\\cdots': '⋯', '\\degree': '°',
};

const SUBSCRIPT_DIGITS: Record<string, string> = {
  '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄',
  '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉',
  '+': '₊', '-': '₋', 'n': 'ₙ', 'i': 'ᵢ', 'j': 'ⱼ', 'k': 'ₖ',
};

const SUPERSCRIPT_CHARS: Record<string, string> = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴',
  '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
  '+': '⁺', '-': '⁻', 'n': 'ⁿ', 'i': 'ⁱ', '*': '*',
};

const LATEX_KEYS_SORTED = Object.keys(LATEX_MAP).sort((a, b) => b.length - a.length);
const LATEX_CMD_REGEX = new RegExp(
  `(${LATEX_KEYS_SORTED.map((k) => k.replace(/\\/g, '\\\\')).join('|')})(?![a-zA-Z])`,
  'g'
);

function replaceSubAndSup(str: string): string {
  // _{01} or _0
  let out = str.replace(/_\{([0-9+\-nijk]+)\}/g, (_, grp: string) =>
    grp.split('').map((c) => SUBSCRIPT_DIGITS[c] || c).join('')
  );
  out = out.replace(/_([0-9nijk])(?![a-zA-Z0-9])/g, (_, c: string) => SUBSCRIPT_DIGITS[c] || `_${c}`);

  // ^{2}, ^{+}, ^{*}
  out = out.replace(/\^\{([0-9+\-ni*]+)\}/g, (_, grp: string) =>
    grp.split('').map((c) => SUPERSCRIPT_CHARS[c] || c).join('')
  );
  out = out.replace(/\^([0-9+\-ni*])(?![a-zA-Z0-9])/g, (_, c: string) => SUPERSCRIPT_CHARS[c] || `^${c}`);

  // Automata state names like q0, q1, Q0, s0, p1 -> q₀, q₁, Q₀, s₀, p₁
  out = out.replace(/\b([qQsSpP])([0-9])\b/g, (_, letter: string, digit: string) =>
    `${letter}${SUBSCRIPT_DIGITS[digit] || digit}`
  );

  // Primes like F', Q', δ' -> F′, Q′, δ′
  out = out.replace(/([A-Za-zδΔΣΓΦΨΩ])'(?![A-Za-z0-9'])/g, '$1′');

  return out;
}

/**
 * Normalizes plain text, SVG labels, Mermaid labels, table cells, etc.
 * Converts ALL LaTeX commands and $...$ wrappers to clean Unicode symbols.
 */
export function normalizePlainSymbols(text: string): string {
  if (!text || typeof text !== 'string') return '';
  let out = text;
  // Unwrap inline $...$ if short math inside SVG/labels
  out = out.replace(/\$([^$\n]{1,60})\$/g, '$1');
  out = out.replace(/\\text\{([^}]*)\}/g, '$1');
  out = out.replace(/\\mathrm\{([^}]*)\}/g, '$1');
  out = out.replace(LATEX_CMD_REGEX, (m) => LATEX_MAP[m] ?? m);
  out = replaceSubAndSup(out);
  return out;
}

/**
 * Normalizes AI output text while preserving fenced code blocks (```...```),
 * inline code (`...`), and genuine multi-term KaTeX math expressions ($...$ / $$...$$).
 */
export function normalizeSymbols(text: string): string {
  if (!text || typeof text !== 'string') return '';

  // Split by fenced code blocks, inline code, and $$...$$ / $...$ so we don't break code or KaTeX equations
  const tokenRegex = /(```[\s\S]*?```|`[^`\n]+`|\$\$[\s\S]*?\$\$|\$[^$\n]+?\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\))/g;
  let result = '';
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      const plainSegment = text.slice(lastIdx, match.index);
      result += replaceSubAndSup(plainSegment.replace(LATEX_CMD_REGEX, (m) => LATEX_MAP[m] ?? m));
    }

    const token = match[0];
    if (token.startsWith('`')) {
      // Leave code blocks untouched
      result += token;
    } else if (token.startsWith('$') && !token.startsWith('$$') && token.length <= 24 && !/[=+\-/*^_{}\\]/.test(token.slice(1, -1))) {
      // Simple variable in $q0$ -> q₀
      result += replaceSubAndSup(token.slice(1, -1));
    } else {
      // Keep real KaTeX equations intact for KaTeX renderer
      result += token;
    }
    lastIdx = tokenRegex.lastIndex;
  }

  if (lastIdx < text.length) {
    const tail = text.slice(lastIdx);
    result += replaceSubAndSup(tail.replace(LATEX_CMD_REGEX, (m) => LATEX_MAP[m] ?? m));
  }

  return result;
}
