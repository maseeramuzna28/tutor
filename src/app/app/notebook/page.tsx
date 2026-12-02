"use client";

import { useState } from "react";
import Link from "next/link";
import useAsync from "@/hooks/useAsync";
import { notebook } from "@/services";
import PageHeader from "@/components/ui/PageHeader";
import RequireRole from "@/components/App/RequireRole";
import { Loading, ErrorState, Empty } from "@/components/ui/States";
import { ArrowRight } from "@/components/Icons";
import { renderMathToHTML } from "@/components/MathStepRenderer";
import { MathBlock } from "@/components/ui/VisualFlowchart";
import { formatDate } from "@/utils/format";

function MyNotebookContent() {
  const [search, setSearch] = useState("");
  const [modeFilter, setModeFilter] = useState<string>("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const { data, loading, error, reload, setData } = useAsync(
    () => notebook.list({ q: search, mode: modeFilter }),
    [search, modeFilter]
  );

  const entries = data || [];
  const activeEntry = entries.find((e: any) => e.id === selectedId) || entries[0] || null;

  const handleDelete = async (id: string) => {
    setData((prev: any) => (prev || []).filter((e: any) => e.id !== id));
    if (selectedId === id) setSelectedId(null);
    await notebook.remove(id);
  };

  return (
    <>
      <PageHeader
        eyebrow="Private Study Archive"
        title="My *Notebook.*"
        lead="Every AI Tutor explanation you save lives here privately — searchable by topic, subject, or mode."
      >
        <Link href="/app/tutor" className="btn btn--primary btn--sm">
          Ask AI Tutor <ArrowRight size={14} />
        </Link>
      </PageHeader>

      <div className="app-body" style={{ maxWidth: 1120, margin: "0 auto" }}>
        {/* Search & Filter Row */}
        <div style={{ display: "flex", gap: 12, marginBottom: 20, flexWrap: "wrap" }}>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search saved questions, formulas, or subjects..."
            style={{
              flex: 1,
              minWidth: 220,
              padding: "8px 12px",
              border: "1px solid var(--rule, #cfccc7)",
              borderRadius: 4,
              fontSize: 13,
            }}
          />
          <select
            value={modeFilter}
            onChange={(e) => setModeFilter(e.target.value)}
            style={{
              padding: "8px 12px",
              border: "1px solid var(--rule, #cfccc7)",
              borderRadius: 4,
              fontSize: 13,
            }}
          >
            <option value="">All Modes</option>
            <option value="vtu">VTU Academic Mode</option>
            <option value="general">General AI Mode</option>
          </select>
        </div>

        {loading && <Loading label="Loading your saved notes..." />}
        {error && <ErrorState error={error} onRetry={reload} />}

        {!loading && entries.length === 0 && (
          <Empty
            title="Your notebook is empty"
            text='Ask a question in AI Tutor and click "Save to Notebook" on any explanation to save it privately here.'
          />
        )}

        {entries.length > 0 && (
          <div className="split-sidebar">
            {/* Saved Notes List */}
            <aside style={{ borderTop: "1px solid var(--rule, #cfccc7)" }}>
              {entries.map((entry: any) => {
                const isSelected = activeEntry?.id === entry.id;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => setSelectedId(entry.id)}
                    style={{
                      width: "100%",
                      textAlign: "left",
                      padding: "12px 10px",
                      background: isSelected ? "var(--surface, #fcfcfb)" : "transparent",
                      border: "none",
                      borderLeft: isSelected ? "3px solid var(--signal, #c8102e)" : "3px solid transparent",
                      borderBottom: "1px solid var(--rule, #cfccc7)",
                      cursor: "pointer",
                    }}
                  >
                    <p style={{ margin: 0, fontWeight: 600, fontSize: 14, color: "var(--ink, #14100f)" }}>
                      {entry.question}
                    </p>
                    <p className="meta" style={{ marginTop: 4 }}>
                      <span className="tag" style={{ marginRight: 6 }}>
                        {entry.mode === "general" ? "General" : entry.subject_code || "VTU"}
                      </span>
                      {formatDate(entry.created_at)}
                    </p>
                  </button>
                );
              })}
            </aside>

            {/* Selected Note Detail */}
            {activeEntry && (
              <article>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    gap: 12,
                    paddingBottom: 12,
                    marginBottom: 16,
                    borderBottom: "1px solid var(--rule, #cfccc7)",
                    flexWrap: "wrap",
                  }}
                >
                  <div>
                    <p className="meta">
                      <span className="tag" style={{ marginRight: 8 }}>
                        {activeEntry.mode === "general"
                          ? "General AI Mode"
                          : `VTU Mode · ${activeEntry.subject_code || "Syllabus"}`}
                      </span>
                      {activeEntry.topic ? `${activeEntry.topic} · ` : ""}
                      Saved {formatDate(activeEntry.created_at)}
                    </p>
                    <h2 style={{ fontSize: 22, fontWeight: 700, margin: "6px 0 0 0" }}>
                      {activeEntry.question}
                    </h2>
                  </div>

                  <div style={{ display: "flex", gap: 10 }}>
                    <Link
                      href={`/app/tutor?q=${encodeURIComponent(activeEntry.question)}${
                        activeEntry.subject_code ? `&subject=${activeEntry.subject_code}` : ""
                      }`}
                      className="btn btn--sm"
                    >
                      Revisit in AI Tutor <ArrowRight size={12} />
                    </Link>
                    <button
                      type="button"
                      className="btn-text"
                      style={{ color: "var(--signal, #c8102e)", fontSize: 12 }}
                      onClick={() => handleDelete(activeEntry.id)}
                    >
                      Delete Note
                    </button>
                  </div>
                </div>

                {activeEntry.answer_text && (
                  <div
                    style={{ fontSize: 15, lineHeight: 1.7, marginBottom: 20 }}
                    dangerouslySetInnerHTML={{ __html: renderMathToHTML(activeEntry.answer_text) }}
                  />
                )}

                {Array.isArray(activeEntry.steps) && activeEntry.steps.length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                    {activeEntry.steps.map((s: any, idx: number) => (
                      <div key={idx} style={{ paddingBottom: 12, borderBottom: "1px solid var(--rule, #cfccc7)" }}>
                        <h3 style={{ fontSize: 16, fontWeight: 700, margin: "0 0 6px 0" }}>
                          Step {idx + 1}: {s.title}
                        </h3>
                        <div
                          style={{ fontSize: 14, lineHeight: 1.65 }}
                          dangerouslySetInnerHTML={{ __html: renderMathToHTML(s.explanation || s.body || "") }}
                        />
                        {(s.equation_or_code || s.latex) && (
                          <div style={{ marginTop: 8 }}>
                            <MathBlock formula={s.equation_or_code || s.latex} />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {Array.isArray(activeEntry.citations) && activeEntry.citations.length > 0 && (
                  <div style={{ marginTop: 20, padding: "10px 14px", background: "var(--surface, #fcfcfb)" }}>
                    <p className="meta" style={{ fontWeight: 700, marginBottom: 4 }}>Source Citations</p>
                    {activeEntry.citations.map((c: any, idx: number) => (
                      <p key={idx} className="meta" style={{ margin: "2px 0" }}>
                        {c.document_name}
                        {c.page_number ? ` · Page ${c.page_number}` : ""}
                        {c.subject_code ? ` · ${c.subject_code}` : ""}
                      </p>
                    ))}
                  </div>
                )}
              </article>
            )}
          </div>
        )}
      </div>
    </>
  );
}

export default function MyNotebookPage() {
  return (
    <RequireRole role="student">
      <MyNotebookContent />
    </RequireRole>
  );
}
