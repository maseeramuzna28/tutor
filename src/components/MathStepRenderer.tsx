"use client";

import { useMemo } from "react";
import katex from "katex";
import { StepItem } from "@/lib/types";

interface MathStepRendererProps {
  steps: StepItem[];
}

export default function MathStepRenderer({ steps }: MathStepRendererProps) {
  return (
    <div className="space-y-3">
      {steps.map((step) => (
        <StepCard key={step.step_number} step={step} />
      ))}
    </div>
  );
}

function StepCard({ step }: { step: StepItem }) {
  const content = step.latex?.trim();
  const isCode = content && (/^```/i.test(content) || /^(?:def |class |#include|public class|int |void )/m.test(content));

  const renderedLatex = useMemo(() => {
    if (!content || isCode) return null;
    try {
      // Strip outer $$ or $ if present for displayMode render
      const cleanFormula = content.replace(/^(\$\$|\$)(.*)\1$/s, "$2").trim();
      return katex.renderToString(cleanFormula, {
        displayMode: true,
        throwOnError: false,
      });
    } catch {
      return content;
    }
  }, [content, isCode]);

  return (
    <div className="craft-panel p-4 transition-all hover:border-indigo-200 shadow-xs">
      <div className="flex items-center gap-2.5 mb-2">
        <div className="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-100 text-indigo-700 text-[11px] font-bold border border-indigo-200 shrink-0">
          {step.step_number}
        </div>
        <h4 className="text-xs font-bold text-slate-900 tracking-tight">{step.title}</h4>
      </div>

      <p className="whitespace-pre-wrap text-xs text-slate-700 leading-relaxed mb-2.5">{step.explanation}</p>

      {renderedLatex && (
        <div className="my-2 overflow-x-auto rounded-lg bg-slate-50 p-3 text-slate-900 border border-slate-200 text-center text-sm shadow-xs">
          <div dangerouslySetInnerHTML={{ __html: renderedLatex }} />
        </div>
      )}

      {isCode && content && (
        <div className="my-2 overflow-x-auto rounded-lg bg-slate-900 p-3 text-emerald-400 font-mono text-xs shadow-xs border border-slate-800">
          <pre>{content.replace(/^```[a-z]*\n?/i, "").replace(/```$/, "")}</pre>
        </div>
      )}
    </div>
  );
}
