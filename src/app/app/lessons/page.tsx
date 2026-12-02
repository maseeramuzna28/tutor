"use client";

import { useState } from "react";
import Link from "next/link";
import useAsync from "@/hooks/useAsync";
import PageHeader from "@/components/ui/PageHeader";
import { Loading, ErrorState, Empty } from "@/components/ui/States";
import RequireRole from "@/components/App/RequireRole";
import { ArrowRight } from "@/components/Icons";

function StageDiagramFallback({ stage }: { stage: any }) {
  const nodes: string[] = Array.isArray(stage.nodes) && stage.nodes.length > 0 ? stage.nodes : [stage.title, stage.focus];
  return (
    <div style={{ padding: "18px 14px", background: "var(--surface, #fcfcfb)", border: "1px solid var(--rule, #cfccc7)" }}>
      <p className="meta" style={{ marginBottom: 10 }}>
        Structured Stage Diagram (Illustration fallback — image generator busy)
      </p>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        {nodes.map((node, idx) => (
          <div key={idx} style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <div style={{ padding: "8px 12px", border: "1px solid var(--ink, #14100f)", background: "#fff", fontSize: 13, fontWeight: 600 }}>
              {node}
            </div>
            {idx < nodes.length - 1 && <span style={{ fontWeight: 700 }}>&rarr;</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

function UnifiedConceptLessonsContent() {
  const { data: savedLessons, loading, error, reload, setData } = useAsync(async () => {
    const res = await fetch("/api/concepts-lessons", { credentials: "include" });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || "Failed to load visual lessons.");
    return json.data || json || [];
  }, []);

  const [topic, setTopic] = useState("");
  const [mode, setMode] = useState<"vtu" | "general">("vtu");
  const [subjectCode, setSubjectCode] = useState("BCS502");
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState("");
  const [activeLesson, setActiveLesson] = useState<any | null>(null);
  const [visualStyle, setVisualStyle] = useState<"cartoon" | "flashcard" | "comic">("cartoon");
  const [stageImages, setStageImages] = useState<Record<string, { url?: string; loading?: boolean; error?: string }>>({});

  const current = activeLesson || (savedLessons && savedLessons[0]) || null;

  const generateStageVisual = async (lesson: any, ill: any, idx: number) => {
    const key = `${lesson.id || "lesson"}::${idx}`;
    setStageImages((prev) => ({ ...prev, [key]: { ...prev[key], loading: true, error: "" } }));
    try {
      const res = await fetch("/api/lessons/image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          topic: lesson.topic,
          stageTitle: ill.title,
          stageNumber: ill.stageNumber || idx + 1,
          style: visualStyle,
          prompt: ill.diagramPrompt || ill.focus || ill.caption || ill.title,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to generate visual.");
      const url = json?.data?.imageUrl || json?.imageUrl;
      if (!url) throw new Error("No image returned.");
      setStageImages((prev) => ({ ...prev, [key]: { url, loading: false, error: "" } }));
    } catch (err: any) {
      setStageImages((prev) => ({
        ...prev,
        [key]: { ...prev[key], loading: false, error: err?.message || "Image generation failed." },
      }));
    }
  };

  const generateVisualLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (topic.trim().length < 3) {
      setGenError("Enter a topic or concept (at least 3 characters).");
      return;
    }
    setGenerating(true);
    setGenError("");
    try {
      const res = await fetch("/api/concepts-lessons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          topic: topic.trim(),
          mode,
          subject_code: mode === "vtu" ? subjectCode : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to generate visual lesson.");
      const created = json.data || json;
      setActiveLesson(created);
      setData((prev: any) => [created, ...(prev || [])]);
      setTopic("");
    } catch (err: any) {
      setGenError(err.message);
    } finally {
      setGenerating(false);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Concept Cluster & Visual Micro Lessons"
        title="Understand hard concepts *visually.*"
        lead="Select any topic to generate a plain-English explanation grounded in VTU syllabus material and four distinct educational stage illustrations."
      />

      <div className="app-body" style={{ maxWidth: 1120, margin: "0 auto" }}>
        {/* Generator Controls */}
        <form
          onSubmit={generateVisualLesson}
          style={{
            marginBottom: 28,
            paddingBottom: 20,
            borderBottom: "1px solid var(--rule, #cfccc7)",
          }}
        >
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
            <div className="field" style={{ minWidth: 150 }}>
              <label>Mode</label>
              <select value={mode} onChange={(e) => setMode(e.target.value as any)}>
                <option value="vtu">VTU Academic (RAG)</option>
                <option value="general">General Concept</option>
              </select>
            </div>

            {mode === "vtu" && (
              <div className="field" style={{ minWidth: 180 }}>
                <label>VTU Subject</label>
                <select value={subjectCode} onChange={(e) => setSubjectCode(e.target.value)}>
                  <option value="BCS502">BCS502 · Computer Networks</option>
                  <option value="BCS503">BCS503 · Theory of Computation</option>
                  <option value="BCS304">BCS304 · Data Structures</option>
                  <option value="BMATS101">BMATS101 · Math M1</option>
                  <option value="BMATS201">BMATS201 · Math M2</option>
                  <option value="BCS301">BCS301 · Math M3</option>
                  <option value="BMATS401">BMATS401 · Math M4</option>
                  <option value="BCS405A">BCS405A · DMS</option>
                </select>
              </div>
            )}

            <div className="field" style={{ flex: 1, minWidth: 240 }}>
              <label htmlFor="concept-topic">Concept or Confusing Topic</label>
              <input
                id="concept-topic"
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g. TCP 3-Way Handshake, NFA to DFA Subset Construction, AVL Tree Rotations"
              />
            </div>

            <button type="submit" className="btn btn--primary" disabled={generating}>
              {generating ? "Generating 4 Visual Stages…" : "Build Visual Lesson"} <ArrowRight />
            </button>
          </div>
          {genError && <p className="field__error" style={{ marginTop: 8 }}>{genError}</p>}
        </form>

        {generating && <Loading label="Retrieving academic context and generating 4 distinct educational illustrations..." />}
        {error && <ErrorState error={error} onRetry={reload} />}
        {loading && <Loading label="Loading visual lessons..." />}

        {!loading && !generating && !current && (
          <Empty
            title="Pick a concept above to start"
            text="TUTO will retrieve syllabus context and generate 4 distinct stage-by-stage educational illustrations."
          />
        )}

        {current && !generating && (
          <div className="split-sidebar">
            {/* Saved Lessons History */}
            <aside style={{ borderTop: "1px solid var(--rule, #cfccc7)" }}>
              <p className="meta" style={{ padding: "8px 4px", fontWeight: 700 }}>Generated Lessons</p>
              {(savedLessons || []).map((l: any) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => setActiveLesson(l)}
                  style={{
                    width: "100%",
                    textAlign: "left",
                    padding: "10px 8px",
                    border: "none",
                    borderLeft: current.id === l.id ? "3px solid var(--signal, #c8102e)" : "3px solid transparent",
                    borderBottom: "1px solid var(--rule, #cfccc7)",
                    background: current.id === l.id ? "var(--surface, #fcfcfb)" : "transparent",
                    cursor: "pointer",
                    fontSize: 13,
                    fontWeight: current.id === l.id ? 700 : 400,
                  }}
                >
                  {l.topic}
                  {l.subject_code && <span className="meta" style={{ display: "block" }}>{l.subject_code}</span>}
                </button>
              ))}
            </aside>

            {/* 4-Stage Visual Breakdown */}
            <article>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
                <div>
                  <span className="tag" style={{ marginRight: 8 }}>
                    {current.mode === "general" ? "General Concept" : `VTU · ${current.subject_code || "Syllabus"}`}
                  </span>
                  <h2 style={{ fontSize: 24, fontWeight: 700, margin: "6px 0 0 0" }}>{current.topic}</h2>
                </div>
                <Link
                  href={`/app/tutor?q=${encodeURIComponent(`Explain ${current.topic} step by step`)}`}
                  className="btn btn--sm"
                >
                  Open in AI Tutor <ArrowRight size={14} />
                </Link>
              </div>

              <p style={{ fontSize: 15, lineHeight: 1.7, marginBottom: 20 }}>{current.explanation}</p>

              {/* Citations if VTU RAG was used */}
              {Array.isArray(current.citations) && current.citations.length > 0 && (
                <div style={{ marginBottom: 22, padding: "10px 14px", background: "var(--surface, #fcfcfb)" }}>
                  <p className="meta" style={{ fontWeight: 700, marginBottom: 4 }}>VTU Sources Used</p>
                  {current.citations.map((c: any, idx: number) => (
                    <p key={idx} className="meta" style={{ margin: "2px 0" }}>
                      {c.document_name}{c.page_number ? ` · Page ${c.page_number}` : ""}
                    </p>
                  ))}
                </div>
              )}

              {/* On-Demand Visual Style Selector */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 10,
                  marginBottom: 16,
                  padding: "10px 14px",
                  background: "var(--surface, #fcfcfb)",
                  border: "1px solid var(--rule, #cfccc7)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <label htmlFor="visual-style-select" className="meta" style={{ fontWeight: 700, margin: 0 }}>
                    Visual Style:
                  </label>
                  <select
                    id="visual-style-select"
                    value={visualStyle}
                    onChange={(e) => setVisualStyle(e.target.value as any)}
                    style={{ padding: "5px 10px", border: "1px solid var(--rule, #cfccc7)", background: "#fff", fontSize: 13 }}
                  >
                    <option value="cartoon">Educational Cartoon Illustration</option>
                    <option value="flashcard">Engineering Flashcard Visual</option>
                    <option value="comic">Sequential Comic-Story Scene</option>
                  </select>
                </div>
                <span className="meta">Click &ldquo;Generate Visual&rdquo; on any stage to render on demand</span>
              </div>

              {/* 4 Distinct Educational Illustrations Grid */}
              <div className="auto-grid-md">
                {(current.illustrations || []).map((ill: any, idx: number) => {
                  const imgKey = `${current.id || "lesson"}::${idx}`;
                  const imgState = stageImages[imgKey];
                  const displayUrl = imgState?.url || ill.imageUrl;

                  return (
                    <figure
                      key={idx}
                      style={{
                        margin: 0,
                        paddingBottom: 16,
                        borderBottom: "1px solid var(--rule, #cfccc7)",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 4 }}>
                        <p className="meta" style={{ fontWeight: 700, color: "var(--signal, #c8102e)", margin: 0 }}>
                          Stage {ill.stageNumber || idx + 1}: {ill.title}
                        </p>
                        <button
                          type="button"
                          className="btn btn--sm"
                          disabled={Boolean(imgState?.loading)}
                          onClick={() => generateStageVisual(current, ill, idx)}
                        >
                          {imgState?.loading ? "Generating…" : displayUrl ? "Regenerate Visual" : "Generate Visual"}
                        </button>
                      </div>
                      <p className="meta" style={{ marginBottom: 10 }}>{ill.focus}</p>

                      {imgState?.loading && (
                        <div style={{ padding: "28px 14px", textAlign: "center", border: "1px solid var(--rule, #cfccc7)", background: "var(--surface, #fcfcfb)", marginBottom: 8 }}>
                          <p className="meta" style={{ margin: 0 }}>Generating {visualStyle} visual via Cloudflare Workers AI…</p>
                        </div>
                      )}

                      {imgState?.error && (
                        <p className="field__error" style={{ marginBottom: 8 }}>
                          {imgState.error}
                        </p>
                      )}

                      {!imgState?.loading && displayUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={displayUrl}
                          alt={`Stage ${ill.stageNumber || idx + 1}: ${ill.title}`}
                          style={{
                            width: "100%",
                            height: "auto",
                            border: "1px solid var(--rule, #cfccc7)",
                            background: "#fff",
                          }}
                        />
                      ) : !imgState?.loading ? (
                        <StageDiagramFallback stage={ill} />
                      ) : null}

                      <figcaption style={{ fontSize: 13, lineHeight: 1.55, marginTop: 10 }}>
                        {ill.caption}
                      </figcaption>
                    </figure>
                  );
                })}
              </div>
            </article>
          </div>
        )}
      </div>
    </>
  );
}

export default function ConceptClusterLessonsPage() {
  return (
    <RequireRole role={["student", "faculty"]}>
      <UnifiedConceptLessonsContent />
    </RequireRole>
  );
}
