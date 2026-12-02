"use client";

import React, { memo } from "react";
import type { StructuredAnswerKey } from "@/lib/ai/answerKey";
import { renderMathToHTML } from "@/components/MathStepRenderer";
import { MathBlock } from "@/components/ui/VisualFlowchart";
import { normalizePlainSymbols, normalizeSymbols } from "@/lib/symbols";

interface AnswerKeyRendererProps {
  question: string;
  answerKey: StructuredAnswerKey;
  provider?: string;
  model?: string;
  cached?: boolean;
  ttftMs?: number;
  durationMs?: number;
}

function renderBoldAndMath(text: string): string {
  const normalized = normalizeSymbols(text);
  const withBold = normalized.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  return renderMathToHTML(withBold);
}

const AnswerKeyRenderer = memo(function AnswerKeyRenderer({
  question,
  answerKey,
  provider,
  model,
  cached,
  ttftMs,
  durationMs,
}: AnswerKeyRendererProps) {
  const marksTotal = (answerKey.marks || []).reduce((acc, m) => acc + (Number(m.marks) || 0), 0);

  return (
    <article
      className="answer-key-card"
      style={{
        background: "#FFFFFF",
        border: "1.5px solid #1B2A5C",
        borderRadius: 6,
        padding: "22px 24px",
        fontFamily: "var(--font-body)",
        color: "#14100f",
      }}
    >
      {/* Top Navy Banner */}
      <header
        style={{
          background: "#1B2A5C",
          color: "#FFFFFF",
          padding: "14px 18px",
          borderRadius: 4,
          marginBottom: 18,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 10,
          fontFamily: "var(--font-body)",
        }}
      >
        <div>
          <span
            style={{
              display: "inline-block",
              background: "#00A3A3",
              color: "#FFFFFF",
              fontSize: 11,
              fontWeight: 700,
              padding: "2px 8px",
              borderRadius: 3,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
              marginBottom: 6,
            }}
          >
            {answerKey.subject} · MODEL ANSWER KEY
          </span>
          <h2
            style={{
              margin: 0,
              fontSize: 19,
              fontWeight: 700,
              fontFamily: "var(--font-display)",
              color: "#FFFFFF",
              lineHeight: 1.3,
            }}
          >
            {question}
          </h2>
        </div>

        <div style={{ textAlign: "right" }}>
          {answerKey.total_marks > 0 && (
            <span
              style={{
                display: "inline-block",
                background: "#FFFFFF",
                color: "#D00000",
                fontFamily: "var(--font-mono)",
                fontWeight: 700,
                fontSize: 13,
                padding: "4px 10px",
                borderRadius: 4,
              }}
            >
              {answerKey.total_marks} Marks
            </span>
          )}
          {(model || ttftMs !== undefined) && (
            <p style={{ margin: "6px 0 0", fontSize: 11, color: "#CFE8FF" }}>
              {cached ? "Instant Cache (<5ms)" : `${provider || "AI"} · ${model || ""} · TTFT ${ttftMs ?? 0}ms · ${durationMs ?? 0}ms`}
            </p>
          )}
        </div>
      </header>

      {/* Answer Blocks */}
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        {(answerKey.answer_blocks || []).map((block, idx) => (
          <section
            key={block.id || idx}
            style={{
              padding: block.kind === "callout" ? "12px 16px" : "8px 0 14px",
              background: block.kind === "callout" ? "#E6F4FF" : "transparent",
              borderLeft: block.kind === "callout" ? "4px solid #1B2A5C" : "none",
              borderBottom: block.kind === "callout" ? "none" : "1px solid #E2E8F0",
              borderRadius: block.kind === "callout" ? 4 : 0,
              breakInside: "avoid",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "baseline",
                flexWrap: "wrap",
                gap: 12,
                marginBottom: 8,
              }}
            >
              <h3
                style={{
                  margin: 0,
                  minWidth: 0,
                  flex: "1 1 220px",
                  fontSize: 16,
                  fontWeight: 700,
                  color: "#1B2A5C",
                  fontFamily: "var(--font-display)",
                }}
              >
                {idx + 1}. {normalizePlainSymbols(block.heading)}
              </h3>
              {block.mark_label && (
                <span
                  style={{
                    color: "#D00000",
                    fontFamily: "var(--font-mono)",
                    fontWeight: 700,
                    fontSize: 13,
                    whiteSpace: "nowrap",
                    flexShrink: 0,
                  }}
                >
                  {normalizePlainSymbols(block.mark_label)}
                </span>
              )}
            </div>

            {block.content && (
              <div
                style={{ fontSize: 15, lineHeight: 1.7, marginBottom: block.bullets?.length ? 8 : 0 }}
                dangerouslySetInnerHTML={{ __html: renderBoldAndMath(block.content) }}
              />
            )}

            {block.bullets && block.bullets.length > 0 && (
              <ul style={{ margin: "4px 0 0", paddingLeft: 20, display: "grid", gap: 6, fontSize: 15, lineHeight: 1.65 }}>
                {block.bullets.map((pt, bi) => (
                  <li key={bi} dangerouslySetInnerHTML={{ __html: renderBoldAndMath(pt) }} />
                ))}
              </ul>
            )}

            {block.table && block.table.headers.length > 0 && (
              <div style={{ overflowX: "auto", marginTop: 8, breakInside: "avoid" }}>
                <table
                  style={{
                    width: "100%",
                    borderCollapse: "collapse",
                    fontSize: 14,
                    fontFamily: "var(--font-body)",
                  }}
                >
                  <thead>
                    <tr style={{ background: "#1B2A5C", color: "#FFFFFF" }}>
                      {block.table.headers.map((h, hi) => (
                        <th
                          key={hi}
                          style={{
                            padding: "8px 10px",
                            textAlign: "left",
                            border: "1px solid #1B2A5C",
                            fontFamily: "var(--font-body)",
                          }}
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.table.rows.map((row, ri) => (
                      <tr key={ri} style={{ background: ri % 2 === 0 ? "#FFFFFF" : "#F4F9FF" }}>
                        {row.map((cell, ci) => (
                          <td
                            key={ci}
                            style={{ padding: "7px 10px", border: "1px solid #CBD5E1" }}
                            dangerouslySetInnerHTML={{ __html: renderBoldAndMath(cell) }}
                          />
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {block.numerical && (
              <div
                style={{
                  marginTop: 8,
                  padding: "12px 14px",
                  background: "#E6F4FF",
                  borderLeft: "4px solid #00A3A3",
                  borderRadius: 4,
                  fontFamily: "var(--font-mono)",
                  fontSize: 13.5,
                  display: "grid",
                  gap: 6,
                }}
              >
                {block.numerical.given.length > 0 && (
                  <div>
                    <strong style={{ color: "#1B2A5C" }}>Given:</strong> {block.numerical.given.join("; ")}
                  </div>
                )}
                {block.numerical.formula && (
                  <div>
                    <strong style={{ color: "#1B2A5C" }}>Formula:</strong>{" "}
                    <MathBlock formula={block.numerical.formula} />
                  </div>
                )}
                {block.numerical.substitution && (
                  <div>
                    <strong style={{ color: "#1B2A5C" }}>Substitution:</strong>{" "}
                    <span dangerouslySetInnerHTML={{ __html: renderMathToHTML(block.numerical.substitution) }} />
                  </div>
                )}
                {block.numerical.working.length > 0 && (
                  <div>
                    <strong style={{ color: "#1B2A5C" }}>Working:</strong>
                    <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                      {block.numerical.working.map((w, wi) => (
                        <li key={wi} dangerouslySetInnerHTML={{ __html: renderMathToHTML(w) }} />
                      ))}
                    </ul>
                  </div>
                )}
                {block.numerical.final_answer && (
                  <div style={{ color: "#1B2A5C", fontWeight: 700 }}>
                    Final Answer:{" "}
                    <span dangerouslySetInnerHTML={{ __html: renderMathToHTML(block.numerical.final_answer) }} />
                  </div>
                )}
                {block.numerical.verification && (
                  <div style={{ color: "#0F766E" }}>
                    <strong>Verification:</strong> {block.numerical.verification}
                  </div>
                )}
              </div>
            )}
          </section>
        ))}

        {/* Inline SVG Diagrams */}
        {(answerKey.diagrams || []).map((diag, di) => (
          <figure
            key={di}
            style={{
              margin: "6px 0",
              padding: "14px 16px",
              background: "#F8FBFF",
              border: "1.5px solid #1B2A5C",
              borderRadius: 6,
              breakInside: "avoid",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 8 }}>
              <figcaption
                style={{
                  fontFamily: "var(--font-outfit), 'Noto Sans Math', 'STIX Two Math', 'Cambria Math', sans-serif",
                  fontWeight: 700,
                  fontSize: 14,
                  color: "#1B2A5C",
                  minWidth: 0,
                  flex: "1 1 220px",
                }}
              >
                {normalizePlainSymbols(diag.figure_number)}: {normalizePlainSymbols(diag.caption)}
              </figcaption>
              {diag.mark_label && (
                <span
                  style={{
                    color: "#D00000",
                    fontFamily: "var(--font-mono)",
                    fontWeight: 700,
                    fontSize: 13,
                    flexShrink: 0,
                  }}
                >
                  {normalizePlainSymbols(diag.mark_label)}
                </span>
              )}
            </div>
            <div
              className="svg-diagram-box"
              style={{ maxWidth: "100%", overflowX: "auto" }}
              dangerouslySetInnerHTML={{ __html: diag.svg }}
            />
          </figure>
        ))}
      </div>

      {/* Exact Mark-Wise Breakup Footer — only shown for actual graded answers */}
      {answerKey.total_marks > 0 && (
        <footer
          style={{
            marginTop: 18,
            padding: "12px 16px",
            background: "#E6F4FF",
            borderLeft: "4px solid #D00000",
            borderRadius: 4,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 10,
            fontFamily: "var(--font-mono-code), monospace",
            fontSize: 13,
            breakInside: "avoid",
          }}
        >
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", color: "#1B2A5C" }}>
            {(answerKey.marks || []).map((m, i) => (
              <span key={i}>
                {m.part}: <strong style={{ color: "#D00000" }}>{m.marks}M</strong>
              </span>
            ))}
          </div>
          <strong style={{ color: "#D00000", fontSize: 15 }}>
            {answerKey.total_line || `Total = ${marksTotal} M`}
          </strong>
        </footer>
      )}
    </article>
  );
});

export default AnswerKeyRenderer;
