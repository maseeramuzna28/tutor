"use client";

import { useMemo } from "react";
import katex from "katex";
import { StepItem } from "@/lib/types";
import { normalizeSymbols } from "@/lib/symbols";

interface MathStepRendererProps {
  steps: StepItem[];
  activeStepNumber?: number;
  onSelectStep?: (stepNumber: number) => void;
}

function normalizeMathDelimiters(str: string): string {
  if (!str) return "";
  let s = str.trim();
  // Fix opening $$ that only closes with a single $
  if (s.startsWith("$$") && !s.slice(2).includes("$$")) {
    s = s.slice(1); // turns $$ into $
  }
  return s;
}

export function renderMathToHTML(str: string, forceBlock = false): string {
  if (!str) return "";
  const trimmed = normalizeSymbols(normalizeMathDelimiters(str));

  // If it's a code block
  if (/^```/i.test(trimmed) || /^(?:def |class |#include|public class|int |void )/m.test(trimmed)) {
    return `<pre class="overflow-x-auto rounded-lg bg-stone-900 p-3 text-emerald-400 font-mono text-xs shadow-xs border border-stone-800"><code>${trimmed.replace(/^```[a-z]*\n?/i, "").replace(/```$/, "")}</code></pre>`;
  }

  // Check if string contains any math delimiters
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
  let match: RegExpExecArray | null;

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

export default function MathStepRenderer({ steps, activeStepNumber, onSelectStep }: MathStepRendererProps) {
  return (
    <div className="space-y-3">
      {steps.map((step) => (
        <StepCard
          key={step.step_number}
          step={step}
          isActive={activeStepNumber === step.step_number}
          onSelect={onSelectStep ? () => onSelectStep(step.step_number) : undefined}
        />
      ))}
    </div>
  );
}

function StepCard({
  step,
  isActive,
  onSelect,
}: {
  step: StepItem;
  isActive?: boolean;
  onSelect?: () => void;
}) {
  const renderedExplanation = useMemo(() => {
    return renderMathToHTML(step.explanation || "", false);
  }, [step.explanation]);

  const renderedLatex = useMemo(() => {
    if (!step.latex) return null;
    return renderMathToHTML(step.latex, true);
  }, [step.latex]);

  return (
    <div
      onClick={onSelect}
      className={`border p-4 transition-all rounded-lg cursor-pointer ${
        isActive
          ? "border-red-600 bg-red-50/30 ring-1 ring-red-500 shadow-xs"
          : "border-stone-200 bg-white hover:border-stone-400"
      }`}
    >
      <div className="flex items-center justify-between gap-2.5 mb-2">
        <div className="flex items-center gap-2">
          <div
            className={`flex h-5 w-5 items-center justify-center rounded-sm font-mono text-[10px] font-bold ${
              isActive ? "bg-red-600 text-white" : "bg-stone-950 text-white"
            }`}
          >
            {step.step_number}
          </div>
          <h4 className="text-xs font-mono uppercase tracking-wider font-bold text-stone-900">
            {step.title}
          </h4>
        </div>

        {isActive && (
          <span className="inline-flex items-center gap-1 text-[9px] font-mono font-bold uppercase tracking-wider text-red-600 bg-red-100 px-1.5 py-0.5 rounded-sm">
            <span className="h-1.5 w-1.5 rounded-full bg-red-600 animate-ping" />
            Active Step
          </span>
        )}
      </div>

      <div
        className="text-xs text-stone-600 leading-relaxed mb-2.5"
        dangerouslySetInnerHTML={{ __html: renderedExplanation }}
      />

      {renderedLatex && (
        <div className="my-2 overflow-x-auto rounded-lg bg-stone-50/80 p-3 text-stone-950 border border-stone-200 text-center text-sm font-mono shadow-xs">
          <div dangerouslySetInnerHTML={{ __html: renderedLatex }} />
        </div>
      )}
    </div>
  );
}
