"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import useAsync from "@/hooks/useAsync";
import { tutor, notebook } from "@/services";
import PageHeader from "@/components/ui/PageHeader";
import Tabs, { TabPanel } from "@/components/ui/Tabs";
import { Loading, ErrorState, Empty } from "@/components/ui/States";
import { ArrowRight, Mic } from "@/components/Icons";
import { Award, BookOpen, ChevronUp, FileCheck, FileText, GraduationCap, SlidersHorizontal, Sparkles } from "lucide-react";
import { timeAgo } from "@/utils/format";
import RequireRole from "@/components/App/RequireRole";
import { MathBlock } from "@/components/ui/VisualFlowchart";
import { speakSocraticTurn, stopAllSpeech } from "@/lib/voice/speechAudioEngine";
import { renderMathToHTML } from "@/components/MathStepRenderer";

const AnswerKeyRenderer = dynamic(() => import("@/components/Tutor/AnswerKeyRenderer"), {
  ssr: false,
  loading: () => <Loading label="Loading Model Answer Key & Diagrams..." />,
});
const PdfRagManager = dynamic(() => import("@/components/Tutor/PdfRagManager"), {
  ssr: false,
  loading: () => <Loading label="Loading PDF Manager..." />,
});

const AK_CACHE_KEY = "tuto_ak_cache_v1";

function readClientCache(key: string) {
  try {
    const raw = localStorage.getItem(AK_CACHE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw);
    const entry = map?.[key];
    if (entry && Date.now() - entry.ts < 1000 * 60 * 60) return entry.val;
  } catch {}
  return null;
}

function writeClientCache(key: string, val: any) {
  try {
    const raw = localStorage.getItem(AK_CACHE_KEY);
    const map = raw ? JSON.parse(raw) : {};
    const keys = Object.keys(map);
    if (keys.length > 40) delete map[keys[0]];
    map[key] = { ts: Date.now(), val };
    localStorage.setItem(AK_CACHE_KEY, JSON.stringify(map));
  } catch {}
}

const VTU_SUBJECTS = [
  { code: "BMATS101", name: "Engineering Mathematics M1", semester: 1 },
  { code: "BMATS201", name: "Engineering Mathematics M2", semester: 2 },
  { code: "BCS301", name: "Engineering Mathematics M3", semester: 3 },
  { code: "BCS304", name: "Data Structures & Algorithms (DSA)", semester: 3 },
  { code: "BMATS401", name: "Engineering Mathematics M4", semester: 4 },
  { code: "BCS405A", name: "Discrete Mathematical Structures", semester: 4 },
  { code: "BCS502", name: "Computer Networks (CN)", semester: 5 },
  { code: "BCS503", name: "Theory of Computation (TOC)", semester: 5 },
];

function StepByStepAnswer({
  answer,
  onFollowUp,
  onRegenerate,
}: {
  answer: any;
  onFollowUp: (q: string) => void;
  onRegenerate: () => void;
}) {
  const steps: any[] = Array.isArray(answer.steps) && answer.steps.length > 0
    ? answer.steps
    : [{ title: answer.concept || "Explanation", explanation: answer.spoken_answer || answer.response || "" }];

  const [revealedCount, setRevealedCount] = useState(1);
  const [simplified, setSimplified] = useState<Record<number, { loading?: boolean; attempts: number; items: string[]; error?: string }>>({});
  const [showSources, setShowSources] = useState(false);
  const [savedNotice, setSavedNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [followUpText, setFollowUpText] = useState("");
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    setRevealedCount(1);
    setSimplified({});
    setSavedNotice("");
    return () => stopAllSpeech();
  }, [answer.id]);

  const simplifyStep = async (idx: number) => {
    const step = steps[idx];
    const prev = simplified[idx] || { attempts: 0, items: [] };
    const nextAttempt = prev.attempts + 1;
    setSimplified((s) => ({ ...s, [idx]: { ...prev, loading: true, error: undefined } }));
    try {
      const r = await tutor.clarify({
        stepIndex: idx,
        stepTitle: step.title,
        stepBody: step.explanation || step.body || "",
        question: answer.question,
        attempt: nextAttempt,
      });
      setSimplified((s) => ({
        ...s,
        [idx]: {
          loading: false,
          attempts: nextAttempt,
          items: [...prev.items, r.text],
        },
      }));
    } catch (err: any) {
      setSimplified((s) => ({
        ...s,
        [idx]: { ...prev, loading: false, error: err.message || "Could not simplify step." },
      }));
    }
  };

  const handleSaveToNotebook = async () => {
    setSaving(true);
    setSavedNotice("");
    try {
      const fullAnswerText =
        answer.spoken_answer ||
        answer.response ||
        steps.map((s, i) => `Step ${i + 1}: ${s.title}\n${s.explanation || s.body || ""}`).join("\n\n");

      await notebook.save({
        question: answer.question,
        answer_text: fullAnswerText,
        steps,
        mode: answer.mode === "general" ? "general" : "vtu",
        subject_code: answer.mode === "general" ? null : (answer.subject_code || answer.subject || null),
        topic: answer.concept || answer.topic || null,
        citations: answer.citations || [],
      });
      setSavedNotice("Saved privately to My Notebook.");
    } catch (err: any) {
      setSavedNotice(err.message || "Could not save note.");
    } finally {
      setSaving(false);
    }
  };

  const toggleSpeak = () => {
    if (speaking) {
      stopAllSpeech();
      setSpeaking(false);
      return;
    }
    const step = steps[Math.min(revealedCount - 1, steps.length - 1)];
    const speech = step?.explanation || step?.body || answer.spoken_answer || "";
    speakSocraticTurn({
      text: `Step ${Math.min(revealedCount, steps.length)}. ${step?.title || ""}. ${speech}`,
      rate: 0.92,
      onStart: () => setSpeaking(true),
      onEnd: () => setSpeaking(false),
      onError: () => setSpeaking(false),
    });
  };

  const isVtu = answer.mode !== "general";
  const citations = Array.isArray(answer.citations) ? answer.citations : [];

  return (
    <section aria-label="Step-by-step teaching" style={{ maxWidth: "52rem" }}>
      {/* Clean Top Action Bar */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 10,
          paddingBottom: 12,
          marginBottom: 20,
          borderBottom: "1px solid var(--rule, #cfccc7)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span className="tag">
            {isVtu ? `VTU RAG · ${answer.subject_code || answer.subject || "2022 Scheme"}` : "General AI"}
          </span>
          {answer.model && (
            <span className="meta">
              Engine: {answer.provider === "groq" ? "Groq" : "Gemini"} ({answer.model})
            </span>
          )}
          {isVtu && answer.insufficient_context && (
            <span className="tag" style={{ background: "#fef2f2", color: "#991b1b" }}>
              Limited Knowledge Base Match
            </span>
          )}
        </div>

        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <button type="button" className="btn-text" onClick={toggleSpeak} style={{ fontSize: 12 }}>
            {speaking ? "Stop Voice" : "Read Step Aloud"}
          </button>
          {isVtu && citations.length > 0 && (
            <button
              type="button"
              className="btn-text"
              onClick={() => setShowSources((v) => !v)}
              style={{ fontSize: 12 }}
            >
              {showSources ? "Hide Sources" : `View Sources (${citations.length})`}
            </button>
          )}
          <button type="button" className="btn-text" onClick={onRegenerate} style={{ fontSize: 12 }}>
            Regenerate
          </button>
          <button
            type="button"
            className="btn btn--sm"
            onClick={handleSaveToNotebook}
            disabled={saving}
          >
            {saving ? "Saving…" : "Save to Notebook"}
          </button>
        </div>
      </div>

      {savedNotice && (
        <p className="notice notice--ok" role="status" style={{ marginBottom: 16 }}>
          {savedNotice}{" "}
          <Link href="/app/notebook" style={{ textDecoration: "underline", marginLeft: 6 }}>
            Open My Notebook
          </Link>
        </p>
      )}

      {/* Expandable Sources Drawer (VTU Mode) */}
      {showSources && citations.length > 0 && (
        <div
          style={{
            marginBottom: 20,
            padding: "12px 16px",
            background: "var(--surface, #fcfcfb)",
            borderLeft: "3px solid var(--ink, #14100f)",
          }}
        >
          <p className="meta" style={{ fontWeight: 700, marginBottom: 6 }}>
            Retrieved VTU Syllabus Sources
          </p>
          {citations.map((c: any, idx: number) => (
            <p key={idx} className="meta" style={{ margin: "3px 0" }}>
              {c.document_name}
              {c.page_number ? ` · Page ${c.page_number}` : ""}
              {c.subject_code ? ` · ${c.subject_code}` : ""}
              {c.excerpt ? ` — "${c.excerpt}"` : ""}
            </p>
          ))}
        </div>
      )}

      {/* Insufficient RAG Context Warning */}
      {isVtu && answer.insufficient_context && !answer.isUploadedPdf && (
        <p className="notice" style={{ marginBottom: 18 }}>
          Note: Retrieved chunks in the VTU database had low coverage for this exact question. Avoid relying on unverified claims without checking your prescribed VTU textbook.
        </p>
      )}

      {/* Readable Question Heading */}
      <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 18, lineHeight: 1.35 }}>
        {answer.question}
      </h2>

      {/* Step-by-Step Progressive Teaching */}
      <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
        {steps.slice(0, revealedCount).map((s: any, idx: number) => {
          const body = s.explanation || s.body || "";
          const formula = s.equation_or_code || s.latex || "";
          const simState = simplified[idx];
          const isCurrent = idx === revealedCount - 1;
          const hasNext = idx + 1 < steps.length;

          return (
            <div
              key={idx}
              style={{
                paddingBottom: 20,
                borderBottom: "1px solid var(--rule, #cfccc7)",
              }}
            >
              <p
                style={{
                  fontFamily: "var(--font-mono, monospace)",
                  fontSize: 11,
                  textTransform: "uppercase",
                  letterSpacing: "0.06em",
                  color: "var(--signal, #c8102e)",
                  marginBottom: 4,
                  fontWeight: 700,
                }}
              >
                Step {idx + 1} of {steps.length}
              </p>

              <h3
                style={{ fontSize: 18, fontWeight: 700, margin: "0 0 10px 0" }}
                dangerouslySetInnerHTML={{ __html: renderMathToHTML(s.title || `Step ${idx + 1}`) }}
              />

              <div
                style={{ fontSize: 15, lineHeight: 1.75, color: "var(--ink, #14100f)" }}
                dangerouslySetInnerHTML={{ __html: renderMathToHTML(body) }}
              />

              {formula && !body.includes(formula) && (
                <div style={{ marginTop: 12 }}>
                  <MathBlock formula={formula} />
                </div>
              )}

              {/* Simplified explanations added dynamically */}
              {simState?.items?.map((simText, si) => (
                <div
                  key={si}
                  style={{
                    marginTop: 14,
                    padding: "12px 16px",
                    background: "var(--surface, #fcfcfb)",
                    borderLeft: "3px solid var(--signal, #c8102e)",
                    fontSize: 14,
                    lineHeight: 1.65,
                  }}
                >
                  <p className="meta" style={{ fontWeight: 700, marginBottom: 4 }}>
                    Simpler Explanation #{si + 1}
                  </p>
                  <div dangerouslySetInnerHTML={{ __html: renderMathToHTML(simText) }} />
                </div>
              ))}

              {simState?.error && (
                <p className="field__error" style={{ marginTop: 8 }}>{simState.error}</p>
              )}

              {/* Step Action Bar: Understood (Next Step) + Simplify More */}
              <div style={{ display: "flex", gap: 10, marginTop: 14, flexWrap: "wrap", alignItems: "center" }}>
                {isCurrent && hasNext && (
                  <button
                    type="button"
                    className="btn btn--primary btn--sm"
                    onClick={() => setRevealedCount((c) => Math.min(steps.length, c + 1))}
                  >
                    Understood — Continue to next step <ArrowRight size={14} />
                  </button>
                )}

                <button
                  type="button"
                  className="btn btn--sm"
                  disabled={simState?.loading}
                  onClick={() => simplifyStep(idx)}
                >
                  {simState?.loading ? "Simplifying…" : "Simplify More"}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Quick Takeaways once final step is reached */}
      {revealedCount >= steps.length && answer.quick_revision?.points?.length > 0 && (
        <div style={{ marginTop: 24, padding: "14px 16px", background: "var(--surface, #fcfcfb)" }}>
          <p className="meta" style={{ fontWeight: 700, marginBottom: 6 }}>
            Final Understanding &amp; Key Takeaways
          </p>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14, lineHeight: 1.6 }}>
            {answer.quick_revision.points.map((pt: string, i: number) => (
              <li key={i}>{pt}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Ask a Follow-Up Question */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (followUpText.trim().length < 2) return;
          onFollowUp(followUpText.trim());
          setFollowUpText("");
        }}
        style={{ display: "flex", gap: 8, marginTop: 24 }}
      >
        <input
          type="text"
          value={followUpText}
          onChange={(e) => setFollowUpText(e.target.value)}
          placeholder="Ask a follow-up question about this topic..."
          style={{
            flex: 1,
            padding: "10px 14px",
            border: "1px solid var(--rule, #cfccc7)",
            borderRadius: 4,
            fontSize: 14,
          }}
        />
        <button type="submit" className="btn btn--primary btn--sm" disabled={followUpText.trim().length < 2}>
          Ask Follow-Up <ArrowRight size={14} />
        </button>
      </form>
    </section>
  );
}

function PdfUploadPanel({
  onAnalyzed,
}: {
  onAnalyzed: (solution: any, uploadedFile: File, initialQuestion: string) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [prompt, setPrompt] = useState("");
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      setError("Please select a PDF document first.");
      return;
    }
    setUploading(true);
    setError("");

    const formData = new FormData();
    formData.append("file", file);
    if (prompt.trim()) formData.append("question", prompt.trim());

    try {
      const res = await fetch("/api/pdf/analyze", { method: "POST", body: formData });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to analyze PDF.");
      onAnalyzed(json.data || json, file, prompt.trim());
    } catch (err: any) {
      setError(err.message || "Failed to analyze PDF.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div style={{ maxWidth: "46rem" }}>
      <p className="meta" style={{ marginBottom: 16 }}>
        Upload any PDF, lecture handout, or image. TUTO reads every page of the document and answers strictly from the uploaded PDF with page citations.
      </p>
      {error && <p className="notice notice--error" role="alert">{error}</p>}
      <form onSubmit={handleUpload}>
        <div className="field">
          <label htmlFor="pdf-doc">PDF or Study Document</label>
          <input
            id="pdf-doc"
            type="file"
            accept=".pdf,application/pdf,image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp,.txt,.md"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
          />
          {file && (
            <p className="meta" style={{ marginTop: 6 }}>
              Selected: <strong>{file.name}</strong> ({(file.size / 1024).toFixed(1)} KB)
            </p>
          )}
        </div>
        <div className="field" style={{ marginTop: 14 }}>
          <label htmlFor="pdf-focus">Question About This PDF (optional)</label>
          <input
            id="pdf-focus"
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Leave blank for full-PDF summary, or ask a specific question"
          />
        </div>
        <button type="submit" className="btn btn--primary" style={{ marginTop: 16 }} disabled={!file || uploading}>
          {uploading ? "Reading Entire PDF…" : "Analyze PDF"} <ArrowRight />
        </button>
      </form>
    </div>
  );
}

function VoicePanel({ onUse }: { onUse: (text: string) => void }) {
  const [listening, setListening] = useState(false);
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const recRef = useRef<any>(null);

  const toggle = () => {
    if (listening) {
      recRef.current?.stop();
      setListening(false);
      return;
    }
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      setErr("Voice input is not supported in this browser.");
      return;
    }
    setErr("");
    const rec = new SR();
    rec.lang = "en-IN";
    rec.interimResults = true;
    rec.onresult = (e: any) =>
      setText(Array.from(e.results).map((r: any) => r[0].transcript).join(" "));
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recRef.current = rec;
    rec.start();
    setListening(true);
  };

  return (
    <div style={{ maxWidth: "40rem" }}>
      <button type="button" className="mic" aria-pressed={listening} onClick={toggle}>
        <Mic size={28} />
      </button>
      <p className="meta" style={{ marginTop: 10 }}>
        {listening ? "Listening… speak clearly." : "Click the mic to speak your question."}
      </p>
      {err && <p className="notice notice--error">{err}</p>}
      <div className="field" style={{ marginTop: 12 }}>
        <label htmlFor="voice-q">Transcript</label>
        <textarea id="voice-q" value={text} onChange={(e) => setText(e.target.value)} />
      </div>
      <button
        type="button"
        className="btn btn--primary"
        disabled={text.trim().length < 3}
        onClick={() => onUse(text)}
      >
        Ask Tutor <ArrowRight />
      </button>
    </div>
  );
}

function TutorContent() {
  const [tab, setTab] = useState("ask");
  const [mode, setMode] = useState<"vtu" | "general">("vtu");
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [answerStyle, setAnswerStyle] = useState<"answer_key" | "step_by_step">("answer_key");
  const [branch, setBranch] = useState<"CSE" | "CSE-AIML">("CSE");
  const [semester, setSemester] = useState<string>("5");
  const [subjectCode, setSubjectCode] = useState<string>("BCS503");
  const [marks, setMarks] = useState<string>("auto");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<any>(null);
  const [batchAnswers, setBatchAnswers] = useState<Array<{
    id: string;
    question: string;
    status: "streaming" | "done" | "error";
    streamPreview?: string;
    data?: any;
    error?: string;
  }>>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [selectedPdfs, setSelectedPdfs] = useState<Array<{ id: string; original_name: string; total_pages?: number | null }>>([]);
  const [pdfOnly, setPdfOnly] = useState(true);
  const [expandedCiteKey, setExpandedCiteKey] = useState<string | null>(null);
  const [activePdf, setActivePdf] = useState<any>(null);

  // Separate conversation histories and IDs per mode
  const vtuHistoryRef = useRef<Array<{ role: "user" | "assistant"; content: string }>>([]);
  const generalHistoryRef = useRef<Array<{ role: "user" | "assistant"; content: string }>>([]);
  const [vtuConvId, setVtuConvId] = useState<string | null>(null);
  const [generalConvId, setGeneralConvId] = useState<string | null>(null);

  const conversations = useAsync(() => tutor.conversations(), []);

  // Reopen conversation from ?conv=<id> or prefill ?q=
  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const convId = sp.get("conv");
    const prefillQ = sp.get("q");
    const prefillSubj = sp.get("subject");
    if (prefillSubj) setSubjectCode(prefillSubj);
    if (prefillQ) setQuestion(prefillQ);

    if (convId) {
      tutor.conversation(convId).then((conv) => {
        if (!conv) return;
        const convMode = conv.mode === "general" ? "general" : "vtu";
        setMode(convMode);
        if (conv.branch) setBranch(conv.branch);
        if (conv.semester) setSemester(String(conv.semester));
        if (conv.subject_code) setSubjectCode(conv.subject_code);
        if (convMode === "vtu") setVtuConvId(conv.id);
        else setGeneralConvId(conv.id);

        const msgs = Array.isArray(conv.messages) ? conv.messages : [];
        const lastAssistant = [...msgs].reverse().find((m: any) => m.role === "assistant" && m.answer);
        if (lastAssistant) {
          setQuestion(lastAssistant.question || conv.title);
          setAnswer({ ...lastAssistant.answer, id: lastAssistant.id, question: lastAssistant.question || conv.title });
        }
      }).catch(() => {});
    }
  }, []);

  const filteredSubjects = VTU_SUBJECTS.filter(
    (s) => !semester || semester === "all" || String(s.semester) === semester
  );
  const subjectsToShow = filteredSubjects.length > 0 ? filteredSubjects : VTU_SUBJECTS;

  const streamSingleAnswerKey = async (qText: string, idx: number) => {
    const usePdfRag = selectedPdfs.length > 0 && pdfOnly;
    const pdfIds = selectedPdfs.map((p) => p.id);
    const cKey = usePdfRag
      ? `pdf::${pdfIds.join(",")}::${marks}::${qText.toLowerCase()}`
      : `${mode}::${marks}::${mode === "vtu" ? subjectCode : "GEN"}::${qText.toLowerCase()}`;
    const cached = readClientCache(cKey);
    if (cached) {
      setBatchAnswers((prev) =>
        prev.map((item, i) => (i === idx ? { ...item, status: "done", data: { ...cached, cached: true } } : item))
      );
      return cached;
    }

    const res = await fetch("/api/tutor/stream", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        question: qText,
        mode,
        pdfOnly: usePdfRag,
        pdfDocumentIds: usePdfRag ? pdfIds : undefined,
        marks: marks !== "auto" ? Number(marks) : undefined,
        subject_code: mode === "vtu" ? subjectCode : undefined,
        branch: mode === "vtu" ? branch : undefined,
        semester: mode === "vtu" ? Number(semester) || 5 : undefined,
      }),
    });

    if (!res.ok || !res.body) {
      const errJson = await res.json().catch(() => ({}));
      throw new Error(errJson?.error || `Stream failed (${res.status})`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let preview = "";
    let finalPayload: any = null;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const events = buffer.split("\n\n");
      buffer = events.pop() || "";

      for (const evt of events) {
        const line = evt.trim();
        if (!line.startsWith("data:")) continue;
        try {
          const parsed = JSON.parse(line.slice(5).trim());
          if (parsed.type === "delta" && parsed.text) {
            preview += parsed.text;
            setBatchAnswers((prev) =>
              prev.map((item, i) => (i === idx ? { ...item, streamPreview: preview } : item))
            );
          } else if (parsed.type === "done") {
            finalPayload = parsed;
            writeClientCache(cKey, parsed);
            setBatchAnswers((prev) =>
              prev.map((item, i) => (i === idx ? { ...item, status: "done", data: parsed } : item))
            );
          } else if (parsed.type === "error") {
            throw new Error(parsed.error || "Streaming error");
          }
        } catch (e: any) {
          if (e?.message && !e.message.includes("JSON")) throw e;
        }
      }
    }

    return finalPayload;
  };

  const ask = async (overrideQ?: string) => {
    const rawText = (overrideQ !== undefined ? overrideQ : question).trim();
    if (rawText.length < 3) {
      setError("Please enter a clear question (at least 3 characters).");
      return;
    }

    // Parallel Model Answer-Key Streaming (single OR multi-line questions)
    if (!activePdf && answerStyle === "answer_key") {
      const qList = rawText
        .split(/\r?\n+/)
        .map((s) => s.replace(/^\s*(?:Q?\d+[.):]\s*)/i, "").trim())
        .filter((s) => s.length >= 3);

      setBusy(true);
      setError("");
      setAnswer(null);
      setBatchAnswers(
        qList.map((qText, i) => ({
          id: `batch-${Date.now()}-${i}`,
          question: qText,
          status: "streaming",
          streamPreview: "",
        }))
      );

      await Promise.allSettled(
        qList.map((qText, idx) =>
          streamSingleAnswerKey(qText, idx).catch((err: any) => {
            setBatchAnswers((prev) =>
              prev.map((item, i) =>
                i === idx ? { ...item, status: "error", error: err?.message || "Failed to generate answer." } : item
              )
            );
          })
        )
      );

      conversations.reload();
      setBusy(false);
      setTab("ask");
      return;
    }

    setBusy(true);
    setError("");
    setBatchAnswers([]);
    try {
      let a: any;
      if (activePdf) {
        const res = await fetch("/api/pdf/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fileName: activePdf.fileName,
            totalPages: activePdf.totalPages,
            pages: activePdf.pages,
            question: rawText,
            marks,
          }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "PDF query failed.");
        a = { ...(json.data || json), id: `pdf-${Date.now()}`, question: rawText, isUploadedPdf: true };
      } else {
        const currentHist = mode === "general" ? generalHistoryRef.current : vtuHistoryRef.current;
        const convId = mode === "general" ? generalConvId : vtuConvId;
        a = await tutor.ask({
          question: rawText,
          mode,
          marks: mode === "vtu" && marks !== "auto" ? Number(marks) : undefined,
          subject_code: mode === "vtu" ? subjectCode : undefined,
          branch: mode === "vtu" ? branch : undefined,
          semester: mode === "vtu" ? Number(semester) || 5 : undefined,
          conversationId: convId,
          history: currentHist,
        });

        const turnSummary = a.spoken_answer || a.response || "";
        const nextHist = [
          ...currentHist,
          { role: "user" as const, content: rawText },
          { role: "assistant" as const, content: turnSummary },
        ].slice(-6);

        if (mode === "general") {
          generalHistoryRef.current = nextHist;
          if (a.conversationId) setGeneralConvId(a.conversationId);
        } else {
          vtuHistoryRef.current = nextHist;
          if (a.conversationId) setVtuConvId(a.conversationId);
        }
        conversations.reload();
      }

      setQuestion(rawText);
      setAnswer(a);
      setTab("ask");
    } catch (err: any) {
      setError(err.message || "Unable to generate answer.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Personal Teaching Engine"
        title="AI *Tutor.*"
        lead="Choose VTU Academic RAG Mode for syllabus-grounded engineering answers, or General AI Mode for coding, math, and everyday learning."
      />

      <div className="app-body">
        <Tabs
          idPrefix="tutor"
          label="Tutor modes"
          value={tab}
          onChange={setTab}
          tabs={[
            { id: "ask", label: "Teach Step-by-Step" },
            { id: "pdf", label: "Upload PDF" },
            { id: "voice", label: "Voice" },
            { id: "history", label: "Saved Conversations" },
          ]}
        />

        <TabPanel idPrefix="tutor" id="ask" value={tab}>
          {/* Animated Collapsible AI Tutor Options (All Sub-Options) */}
          <div className="tutor-options-shell">
            <button
              type="button"
              className={`tutor-options-toolbar${optionsOpen ? " is-collapsed-hidden" : ""}`}
              onClick={() => setOptionsOpen(true)}
              aria-expanded={optionsOpen}
              aria-label="Open AI Tutor options"
            >
              <span className="tutor-opt-chip">
                {mode === "vtu" ? <BookOpen size={13} aria-hidden="true" /> : <Sparkles size={13} aria-hidden="true" />}
                {mode === "vtu" ? "VTU" : "General"}
              </span>
              <span className="tutor-opt-chip">
                <FileText size={13} aria-hidden="true" />
                {answerStyle === "answer_key" ? "Answer Key" : "Step-by-Step"}
              </span>
              {mode === "vtu" && !activePdf && (
                <>
                  <span className="tutor-opt-chip">
                    <GraduationCap size={13} aria-hidden="true" />
                    {subjectCode}
                  </span>
                  <span className="tutor-opt-chip">
                    <Award size={13} aria-hidden="true" />
                    {marks === "auto" ? "Auto" : `${marks}M`}
                  </span>
                </>
              )}
              {selectedPdfs.length > 0 && (
                <span className="tutor-opt-chip">
                  <FileCheck size={13} aria-hidden="true" />
                  {pdfOnly ? "PDF Only" : "PDF + VTU"}
                </span>
              )}
              <SlidersHorizontal size={14} aria-hidden="true" style={{ marginLeft: 2, opacity: 0.85 }} />
            </button>

            <div className={`tutor-options-panel${optionsOpen ? " is-open" : ""}`}>
              <div className="tutor-options-panel__inner">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                  <span className="caption" style={{ color: "var(--muted)", textTransform: "uppercase" }}>
                    Tutor Options
                  </span>
                  <button
                    type="button"
                    className="btn-text"
                    onClick={() => setOptionsOpen(false)}
                    style={{ fontSize: 12, display: "inline-flex", alignItems: "center", gap: 4 }}
                  >
                    Collapse <ChevronUp size={13} aria-hidden="true" />
                  </button>
                </div>

                {/* Dual-Mode & Format Switcher */}
                <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center", marginBottom: 14 }}>
                  <div className="seg" role="tablist" aria-label="AI Tutor Mode">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === "vtu"}
                      aria-pressed={mode === "vtu"}
                      onClick={() => {
                        setMode("vtu");
                        setOptionsOpen(false);
                      }}
                    >
                      Mode 1: VTU Academic (RAG)
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === "general"}
                      aria-pressed={mode === "general"}
                      onClick={() => {
                        setMode("general");
                        setOptionsOpen(false);
                      }}
                    >
                      Mode 2: General AI (Groq)
                    </button>
                  </div>

                  <div className="seg" role="tablist" aria-label="Answer Style">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={answerStyle === "answer_key"}
                      aria-pressed={answerStyle === "answer_key"}
                      onClick={() => {
                        setAnswerStyle("answer_key");
                        setOptionsOpen(false);
                      }}
                    >
                      Model Answer Key (Streaming + SVG)
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={answerStyle === "step_by_step"}
                      aria-pressed={answerStyle === "step_by_step"}
                      onClick={() => {
                        setAnswerStyle("step_by_step");
                        setOptionsOpen(false);
                      }}
                    >
                      Step-by-Step Teacher
                    </button>
                  </div>
                </div>

                {/* VTU Subject & Syllabus Selection ONLY shown in VTU Mode */}
                {mode === "vtu" && !activePdf && (
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
                      gap: 12,
                      marginBottom: selectedPdfs.length > 0 ? 14 : 0,
                    }}
                  >
                    <div className="field">
                      <label htmlFor="vtu-branch">Branch</label>
                      <select
                        id="vtu-branch"
                        value={branch}
                        onChange={(e) => {
                          setBranch(e.target.value as any);
                          setOptionsOpen(false);
                        }}
                      >
                        <option value="CSE">CSE</option>
                        <option value="CSE-AIML">CSE (AIML)</option>
                      </select>
                    </div>

                    <div className="field">
                      <label htmlFor="vtu-sem">Semester</label>
                      <select
                        id="vtu-sem"
                        value={semester}
                        onChange={(e) => {
                          const nextSem = e.target.value;
                          setSemester(nextSem);
                          const firstMatch = VTU_SUBJECTS.find((s) => nextSem === "all" || String(s.semester) === nextSem);
                          if (firstMatch) setSubjectCode(firstMatch.code);
                          setOptionsOpen(false);
                        }}
                      >
                        <option value="all">All Semesters</option>
                        <option value="1">Semester 1</option>
                        <option value="2">Semester 2</option>
                        <option value="3">Semester 3</option>
                        <option value="4">Semester 4</option>
                        <option value="5">Semester 5</option>
                      </select>
                    </div>

                    <div className="field">
                      <label htmlFor="vtu-subj">Subject</label>
                      <select
                        id="vtu-subj"
                        value={subjectCode}
                        onChange={(e) => {
                          const next = e.target.value;
                          setSubjectCode(next);
                          setSelectedPdfs((prev) => prev.filter((p: any) => !p.subject_code || p.subject_code === next));
                          setOptionsOpen(false);
                        }}
                      >
                        {subjectsToShow.map((s) => (
                          <option key={s.code} value={s.code}>
                            {s.code} · {s.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="field">
                      <label htmlFor="vtu-marks">Marks Mode</label>
                      <select
                        id="vtu-marks"
                        value={marks}
                        onChange={(e) => {
                          setMarks(e.target.value);
                          setOptionsOpen(false);
                        }}
                      >
                        <option value="auto">Auto</option>
                        <option value="2">2 Marks</option>
                        <option value="5">5 Marks</option>
                        <option value="6">6 Marks</option>
                        <option value="8">8 Marks</option>
                        <option value="10">10 Marks</option>
                      </select>
                    </div>
                  </div>
                )}

                {selectedPdfs.length > 0 && (
                  <div
                    style={{
                      padding: "10px 14px",
                      background: "#E6F4FF",
                      border: "1.5px solid #1B2A5C",
                      borderRadius: 6,
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: 10,
                    }}
                  >
                    <div style={{ fontSize: 13 }}>
                      <strong style={{ color: "#1B2A5C" }}>Active PDF(s):</strong>{" "}
                      {selectedPdfs.map((p) => p.original_name).join(", ")}
                    </div>
                    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                      <div className="seg" role="group" aria-label="PDF Answer Scope">
                        <button
                          type="button"
                          aria-pressed={pdfOnly}
                          onClick={() => {
                            setPdfOnly(true);
                            setOptionsOpen(false);
                          }}
                        >
                          Answer from PDF only
                        </button>
                        <button
                          type="button"
                          aria-pressed={!pdfOnly}
                          onClick={() => {
                            setPdfOnly(false);
                            setOptionsOpen(false);
                          }}
                        >
                          Answer normally
                        </button>
                      </div>
                      <button
                        type="button"
                        className="btn-text"
                        onClick={() => setTab("pdf")}
                      >
                        Replace
                      </button>
                      <button
                        type="button"
                        className="btn-text"
                        onClick={() => setSelectedPdfs([])}
                      >
                        Remove PDF
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {activePdf && (
            <div
              style={{
                maxWidth: "52rem",
                marginBottom: 16,
                padding: "10px 14px",
                background: "rgba(16, 185, 129, 0.08)",
                border: "1px solid rgba(16, 185, 129, 0.35)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 10,
              }}
            >
              <span style={{ fontSize: 13 }}>
                <strong>PDF Grounded Mode:</strong> {activePdf.fileName} ({activePdf.totalPages} pages)
              </span>
              <button type="button" className="btn-text" onClick={() => setActivePdf(null)}>
                Clear PDF
              </button>
            </div>
          )}

          <form
            className="form"
            style={{ maxWidth: "52rem" }}
            onSubmit={(e) => {
              e.preventDefault();
              ask();
            }}
          >

            <div className="field" data-invalid={error ? "true" : "false"}>
              <label htmlFor="tutor-q">
                {mode === "vtu" ? "Ask a VTU Syllabus Question" : "Ask Anything (Coding, Math, Concepts, Writing)"}
              </label>
              <textarea
                id="tutor-q"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder={
                  mode === "vtu"
                    ? "e.g. Convert (01 + 1)* to NFA using Thompson's construction"
                    : "e.g. Explain Binary Search step by step with a Python example"
                }
              />
              {error && (
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginTop: 4 }}>
                  <span className="field__error">{error}</span>
                  <button type="button" className="btn-text" onClick={() => ask()} disabled={busy}>
                    Retry
                  </button>
                </div>
              )}
            </div>

            <button type="submit" className="btn btn--primary" disabled={busy}>
              {busy ? "Preparing step-by-step lesson…" : "Start Step-by-Step Explanation"} <ArrowRight />
            </button>
          </form>

          {busy && answerStyle === "step_by_step" && <Loading label="Building step-by-step lesson..." />}

          {/* Streaming Parallel Model Answer Key Results */}
          {batchAnswers.length > 0 && (
            <div style={{ marginTop: 28, display: "grid", gap: 22, maxWidth: "56rem" }}>
              {batchAnswers.some((b) => b.status === "done" && b.data?.answerKey?.total_marks > 0) && (
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                  <span className="meta">
                    Completed {batchAnswers.filter((b) => b.status === "done").length} of {batchAnswers.length} question(s)
                  </span>
                  <button
                    type="button"
                    className="btn btn--primary btn--sm"
                    onClick={async () => {
                      const { exportAnswerKeyPdf } = await import("@/components/Tutor/AnswerKeyPdfExporter");
                      const ready = batchAnswers
                        .filter((b) => b.status === "done" && b.data?.answerKey)
                        .map((b) => ({ question: b.question, answerKey: b.data.answerKey }));
                      exportAnswerKeyPdf(ready, "TUTO Model Answer Key");
                    }}
                  >
                    Download Model Answer Key PDF (A4)
                  </button>
                </div>
              )}

              {batchAnswers.map((item) => (
                <div key={item.id}>
                  {item.status === "streaming" && (
                    <div className="card" style={{ borderLeft: "4px solid #1B2A5C" }}>
                      <p className="card__label">Streaming Answer Key...</p>
                      <h3 style={{ margin: "0 0 8px", fontSize: 16, color: "#1B2A5C" }}>{item.question}</h3>
                      <div className="state__bar" style={{ marginBottom: 10 }} />
                      {item.streamPreview && (
                        <p className="meta" style={{ fontFamily: "var(--font-mono-code), monospace", whiteSpace: "pre-wrap", maxHeight: 90, overflow: "hidden" }}>
                          {item.streamPreview.slice(-260)}
                        </p>
                      )}
                    </div>
                  )}
                  {item.status === "error" && (
                    <ErrorState error={{ message: item.error }} onRetry={() => ask(item.question)} />
                  )}
                  {item.status === "done" && item.data?.answerKey && (
                    <div>
                      <AnswerKeyRenderer
                        question={item.question}
                        answerKey={item.data.answerKey}
                        provider={item.data.provider}
                        model={item.data.model}
                        cached={item.data.cached}
                        ttftMs={item.data.ttftMs}
                        durationMs={item.data.durationMs}
                      />
                      {Array.isArray(item.data.citations) && item.data.citations.length > 0 && (
                        <div style={{ marginTop: 8, padding: "10px 14px", background: "#F8FBFF", border: "1px solid var(--rule, #cfccc7)", borderRadius: 6 }}>
                          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                            <span className="meta" style={{ fontWeight: 700 }}>Sources:</span>
                            {item.data.citations.map((c: any, ci: number) => {
                              const citeKey = `${item.id}-${ci}`;
                              const open = expandedCiteKey === citeKey;
                              return (
                                <button
                                  key={citeKey}
                                  type="button"
                                  className="btn-text"
                                  style={{ fontSize: 12, padding: "2px 8px" }}
                                  onClick={() => setExpandedCiteKey(open ? null : citeKey)}
                                >
                                  {c.document_name} [p. {c.page_number || 1}]
                                </button>
                              );
                            })}
                          </div>
                          {item.data.citations.map((c: any, ci: number) => {
                            const citeKey = `${item.id}-${ci}`;
                            if (expandedCiteKey !== citeKey || !c.excerpt) return null;
                            return (
                              <p key={`ex-${citeKey}`} className="meta" style={{ marginTop: 8, padding: "8px 10px", background: "#fff", borderLeft: "3px solid #00A3A3" }}>
                                <strong>{c.document_name} (p. {c.page_number || 1}):</strong> &ldquo;{c.excerpt}&rdquo;
                              </p>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {answer && !busy && (
            <div style={{ marginTop: 28 }}>
              <StepByStepAnswer
                answer={answer}
                onFollowUp={(fq) => ask(fq)}
                onRegenerate={() => ask(answer.question)}
              />
            </div>
          )}
        </TabPanel>

        <TabPanel idPrefix="tutor" id="pdf" value={tab}>
          <PdfRagManager
            subjectCode={subjectCode}
            selectedIds={selectedPdfs.map((p) => p.id)}
            onSelectionChange={(docs) => {
              setSelectedPdfs(docs);
              if (docs.length > 0) setPdfOnly(true);
            }}
            onAskReady={() => {
              setAnswerStyle("answer_key");
              setTab("ask");
            }}
          />
        </TabPanel>

        <TabPanel idPrefix="tutor" id="voice" value={tab}>
          <VoicePanel onUse={(t) => ask(t)} />
        </TabPanel>

        <TabPanel idPrefix="tutor" id="history" value={tab}>
          {conversations.loading && <Loading />}
          {conversations.error && <ErrorState error={conversations.error} onRetry={conversations.reload} />}
          {conversations.data && conversations.data.length === 0 && (
            <Empty title="No saved conversations yet" text="Questions you ask in VTU or General mode are automatically saved here." />
          )}
          {conversations.data && conversations.data.length > 0 && (
            <ul className="list" style={{ maxWidth: "48rem" }}>
              {conversations.data.map((c: any) => (
                <li key={c.id} className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
                  <div>
                    <p style={{ margin: 0, fontWeight: 500 }}>{c.title}</p>
                    <p className="meta">
                      <span className="tag" style={{ marginRight: 6 }}>
                        {c.mode === "general" ? "General AI" : `VTU · ${c.subject_code || "RAG"}`}
                      </span>
                      {timeAgo(c.updated_at)}
                    </p>
                  </div>
                  <Link href={`/app/tutor?conv=${c.id}`} className="btn-text">
                    Reopen <ArrowRight size={12} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </TabPanel>
      </div>
    </>
  );
}

export default function TutorPage() {
  return (
    <RequireRole>
      <TutorContent />
    </RequireRole>
  );
}
