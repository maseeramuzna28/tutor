import katex from "katex";

function normalizeMathDelimiters(str) {
  if (!str) return "";
  let s = str.trim();
  // Fix opening $$ that only closes with a single $
  if (s.startsWith("$$") && !s.slice(2).includes("$$")) {
    s = s.slice(1); // turns $$ into $
  }
  return s;
}

export function renderMathToHTML(str, forceBlock = false) {
  if (!str) return "";
  const trimmed = normalizeMathDelimiters(str);

  // If it's a code block
  if (/^```/i.test(trimmed) || /^(?:def |class |#include|public class|int |void )/m.test(trimmed)) {
    return `<pre class="overflow-x-auto rounded-lg bg-stone-900 p-3 text-emerald-400 font-mono text-xs shadow-xs border border-stone-800"><code>${trimmed.replace(/^```[a-z]*\n?/i, "").replace(/```$/, "")}</code></pre>`;
  }

  // Check if string contains any $ delimiters or LaTeX delimiters
  const hasDelimiters = /\$|\\\[|\\\(/.test(trimmed);

  if (!hasDelimiters) {
    if (forceBlock) {
      try {
        return katex.renderToString(trimmed, { displayMode: true, throwOnError: true });
      } catch {
        return `<span class="font-mono text-xs text-stone-800">${trimmed}</span>`;
      }
    } else {
      return trimmed;
    }
  }

  // Tokenize string for $$...$$, $...$, \\[...\\], \\(...\\)
  const mathRegex = /(\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\$[^\$]+?\$|\\\([\s\S]*?\\\))/g;
  let result = "";
  let lastIndex = 0;
  let match;

  while ((match = mathRegex.exec(trimmed)) !== null) {
    if (match.index > lastIndex) {
      result += trimmed.slice(lastIndex, match.index);
    }
    const token = match[0];
    let formula = token;
    let isDisplay = forceBlock;

    if (token.startsWith("$$") && token.endsWith("$$")) {
      formula = token.slice(2, -2).trim();
      isDisplay = true;
    } else if (token.startsWith("\\[") && token.endsWith("\\]")) {
      formula = token.slice(2, -2).trim();
      isDisplay = true;
    } else if (token.startsWith("\\(") && token.endsWith("\\)")) {
      formula = token.slice(2, -2).trim();
      isDisplay = false;
    } else if (token.startsWith("$") && token.endsWith("$")) {
      formula = token.slice(1, -1).trim();
      isDisplay = forceBlock;
    }

    try {
      result += katex.renderToString(formula, {
        displayMode: isDisplay,
        throwOnError: true,
      });
    } catch {
      const safe = formula.replace(/</g, "&lt;").replace(/>/g, "&gt;");
      result += `<code class="font-mono text-xs font-semibold text-stone-800 bg-stone-100 px-1 py-0.5 rounded">${safe}</code>`;
    }
    lastIndex = mathRegex.lastIndex;
  }

  if (lastIndex < trimmed.length) {
    result += trimmed.slice(lastIndex);
  }

  return result;
}

const test1 = "State $q_0 \\xrightarrow{0} q_1$ and $q_2 \\xrightarrow{1} q_3$";
const test3 = "$$S \\xrightarrow{\\epsilon} \\{01 \\text{ start}, 1 \\text{ start}\\}$ and respective ends to final state $F$.";
const test4 = "$$S_{new} \\xrightarrow{\\epsilon} S, F \\xrightarrow{\\epsilon} F_{new}$, and loop back $F \\xrightarrow{\\epsilon} S$.";

console.log("TEST 1 - contains katex-error?", renderMathToHTML(test1, true).includes("katex-error"));
console.log("TEST 3 - contains katex-error?", renderMathToHTML(test3, true).includes("katex-error"));
console.log("TEST 4 - contains katex-error?", renderMathToHTML(test4, true).includes("katex-error"));
