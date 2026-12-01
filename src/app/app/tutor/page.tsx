"use client";

import { useEffect, useRef, useState } from "react";
import useAsync from "@/hooks/useAsync";
import { tutor } from "@/services";
import PageHeader from "@/components/ui/PageHeader";
import Tabs, { TabPanel } from "@/components/ui/Tabs";
import { Loading, ErrorState, Empty } from "@/components/ui/States";
import { Mic, ArrowRight } from "@/components/Icons";
import { timeAgo } from "@/utils/format";
import RequireRole from "@/components/App/RequireRole";
import VisualFlowchart, { MathBlock } from "@/components/ui/VisualFlowchart";
import SocraticTutorCompanion from "@/components/SocraticTutorCompanion";
import { Question } from "@/lib/types";
import { speakSocraticTurn, stopAllSpeech } from "@/lib/voice/speechAudioEngine";
import { renderMathToHTML } from "@/components/MathStepRenderer";

function AnswerView({
  answer,
  shown,
  setShown,
}: {
  answer: {
    id: string;
    question: string;
    isDemo: boolean;
    concept?: string;
    root_cause?: string;
    subject?: string;
    flowchart?: any;
    steps: Array<{ title: string; body: string; latex?: string }>;
  };
  shown: number;
  setShown: (n: number | ((prev: number) => number)) => void;
}) {
  const [more, setMore] = useState<Record<number, { loading?: boolean; text?: string; error?: string }>>({});
  const [speaking, setSpeaking] = useState(false);
  const [canSpeak, setCanSpeak] = useState(false);
  const [pinned, setPinned] = useState(false);

  const pinToNotebook = () => {
    try {
      const stored = localStorage.getItem("tuto_notebook_pages_v1");
      const currentPages = stored ? JSON.parse(stored) : [];
      const newPage = {
        id: `page-${Date.now()}`,
        title: `${answer.concept || 'Tutor Solution'}: ${answer.question.slice(0, 35)}`,
        subject: answer.subject || "Academic Studies",
        updatedAt: "Just now",
        content: `# ${answer.concept || 'AI Socratic Solution'}\n\n**Question**: ${answer.question}\n\n**Prerequisite Knowledge Gap**: ${answer.root_cause || 'None'}\n\n## Step-by-Step Proof Pipeline\n` +
          answer.steps.map((s: any, idx: number) => `### Step ${idx + 1}: ${s.title}\n${s.body}`).join('\n\n') +
          ((answer as any).analogy ? `\n\n> **Analogy**: ${(answer as any).analogy}\n` : '') +
          `\n*Captured from AI Tutor on ${new Date().toLocaleDateString()}*\n`,
      };
      localStorage.setItem("tuto_notebook_pages_v1", JSON.stringify([newPage, ...currentPages]));
      setPinned(true);
      setTimeout(() => setPinned(false), 3000);
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    setCanSpeak(typeof window !== "undefined" && "speechSynthesis" in window);
    return () => {
      stopAllSpeech();
    };
  }, []);

  const clarify = async (i: number) => {
    setMore((m) => ({ ...m, [i]: { loading: true } }));
    try {
      const r = await tutor.clarify({
        answerId: answer.id,
        stepIndex: i,
        stepTitle: answer.steps[i].title,
      });
      setMore((m) => ({ ...m, [i]: { text: r.text } }));
    } catch (err: any) {
      setMore((m) => ({ ...m, [i]: { error: err.message } }));
    }
  };

  const toggleSpeak = () => {
    if (speaking) {
      stopAllSpeech();
      setSpeaking(false);
      return;
    }
    const currentStep = answer.steps[shown - 1] || answer.steps[0];
    const text =
      (currentStep as any).teaching_speech ||
      `Step ${shown}. ${currentStep.title}. ${(currentStep.body || '').split('.')[0]}.`;
    const checkQ = (currentStep as any).check_question || "Does this make intuitive sense?";

    speakSocraticTurn({
      text,
      checkQuestion: checkQ,
      rate: 0.90, // Calibrated 0.90x speed for Siri-level clarity
      onStart: () => setSpeaking(true),
      onEnd: () => setSpeaking(false),
      onError: () => setSpeaking(false),
    });
  };

  const adaptedQuestion: Question = {
    id: answer.id,
    text: answer.question,
    spoken_answer: (answer as any).spoken_answer || answer.steps[0]?.body || "",
    tutor_intro: (answer as any).tutor_intro,
    tutor_wrapup: (answer as any).tutor_wrapup,
    steps: answer.steps.map((s: any, idx: number) => ({
      step_number: s.step_number || s.step || idx + 1,
      title: s.title || `Step ${idx + 1}`,
      explanation: s.body || s.explanation || "",
      latex: s.latex || s.equation_or_code,
      teaching_speech: s.teaching_speech || `Step ${idx + 1}: ${s.title}. ${(s.body || '').split('.')[0]}.`,
      check_question: s.check_question || "Does this step make intuitive sense so far?",
      auto_notes: s.auto_notes,
    })),
    subject: answer.subject || "Data Structures & Algorithms",
    concept: answer.concept || "Root-Cause Learning",
    root_cause: answer.root_cause || "Fundamental Invariant Transition",
    visibility: "private",
    resolution_status: "open",
    college: "Campus",
    created_at: new Date().toISOString(),
  };

  return (
    <section className="grid" aria-label="Answer">
      {answer.isDemo ? (
        <p className="notice">
          Demo response. This was not written by an AI. It shows how a step by step answer will look once the AI backend is connected.
        </p>
      ) : (
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "8px",
            padding: "6px 14px",
            background: "rgba(200, 16, 46, 0.06)",
            border: "1px solid rgba(200, 16, 46, 0.25)",
            color: "var(--signal-red, #c8102e)",
            fontFamily: "var(--font-mono, monospace)",
            fontSize: "12px",
            letterSpacing: "0.04em",
            textTransform: "uppercase",
            borderRadius: "2px",
            marginBottom: "16px",
            width: "fit-content",
          }}
        >
          <span
            style={{
              display: "inline-block",
              width: "7px",
              height: "7px",
              borderRadius: "50%",
              background: "#10b981",
              boxShadow: "0 0 8px rgba(16, 185, 129, 0.6)",
            }}
          />
          Interactive Socratic Session Active • {(answer as any).model || "TUTO Academic Engine"}
        </div>
      )}

      {/* Verified VTU 2022 Scheme PDF Citations or Uploaded PDF Evidence Citations */}
      {(answer as any).citations && (answer as any).citations.length > 0 && (
        <div style={{
          marginBottom: "16px",
          padding: "10px 14px",
          background: (answer as any).foundInPdf === false ? "rgba(239, 68, 68, 0.08)" : "rgba(16, 185, 129, 0.08)",
          border: (answer as any).foundInPdf === false ? "1px solid rgba(239, 68, 68, 0.35)" : "1px solid rgba(16, 185, 129, 0.3)",
          borderRadius: "4px"
        }}>
          <div style={{
            fontSize: "10px",
            fontFamily: "var(--font-mono, monospace)",
            fontWeight: "bold",
            textTransform: "uppercase",
            letterSpacing: "0.05em",
            color: (answer as any).foundInPdf === false ? "#991b1b" : "#065f46",
            marginBottom: "4px"
          }}>
            {(answer as any).isUploadedPdf
              ? ((answer as any).foundInPdf === false
                  ? "Uploaded PDF Checked — Requested Topic Not Found in Document"
                  : `Uploaded PDF Evidence Citations (${(answer as any).totalPages || 1} Pages Scanned)`)
              : "Verified VTU 2022 Scheme Syllabus Citations"}
          </div>
          {(answer as any).citations.map((c: any, i: number) => (
            <div key={i} style={{ fontSize: "12px", fontFamily: "var(--font-mono, monospace)", color: (answer as any).foundInPdf === false ? "#b91c1c" : "#047857", marginBottom: "2px" }}>
              📄 {c.document_name}{c.page_number ? ` · p.${c.page_number}` : ""} · {c.subject_code}
              {c.excerpt ? <span style={{ display: "block", fontSize: "11px", opacity: 0.85, fontStyle: "italic" }}>&ldquo;{c.excerpt}&rdquo;</span> : null}
            </div>
          ))}
        </div>
      )}

      {/* Estimated Answer Structure & Mark Breakdown */}
      {(answer as any).estimated_marks_distribution && (answer as any).estimated_marks_distribution.length > 0 && (
        <div style={{
          marginBottom: "16px",
          padding: "10px 14px",
          background: "var(--surface)",
          border: "1px solid var(--rule)",
          borderRadius: "4px"
        }}>
          <div style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: "8px"
          }}>
            <span style={{
              fontSize: "10px",
              fontFamily: "var(--font-mono, monospace)",
              fontWeight: "bold",
              textTransform: "uppercase",
              letterSpacing: "0.05em",
              color: "var(--text-muted)"
            }}>
              {(answer as any).is_official_marking_scheme ? "Official VTU Marking Scheme" : "Estimated Answer Structure"}
            </span>
            {(answer as any).marks && (
              <span style={{ fontSize: "10px", fontFamily: "var(--font-mono, monospace)", color: "var(--signal)" }}>
                {(answer as any).marks} Marks Total
              </span>
            )}
          </div>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            {(answer as any).estimated_marks_distribution.map((item: any, idx: number) => (
              <div key={idx} style={{
                background: "var(--paper)",
                border: "1px solid var(--rule)",
                padding: "4px 8px",
                borderRadius: "2px",
                fontSize: "11px"
              }}>
                <strong style={{ color: "var(--signal)", marginRight: "4px" }}>{item.marks}M</strong>
                <span>{item.section}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Socratic Interactive AI Tutor Companion */}
      <div style={{ marginBottom: "20px" }}>
        <SocraticTutorCompanion
          question={adaptedQuestion}
          activeStepIndex={Math.max(0, shown - 1)}
          onStepChange={(newIdx) => setShown(newIdx + 1)}
        />
      </div>

      {/* Visual Pipeline Flowchart & Concept Diagram */}
      <VisualFlowchart
        flowchart={
          answer.flowchart || {
            title: "Solution Logic Pipeline",
            nodes: [
              {
                id: "start",
                label: answer.question.length > 30 ? answer.question.slice(0, 28) + "..." : answer.question,
                type: "start",
                stepIndex: 0,
                tag: "Problem State",
                desc: "Define boundary conditions and unknowns.",
              },
              ...answer.steps.map((s, idx) => ({
                id: `step-${idx + 1}`,
                label: s.title,
                type: idx === answer.steps.length - 1 ? "end" : (idx === 1 ? "decision" : "process"),
                stepIndex: idx,
                tag: `Step ${idx + 1}`,
                desc: (s.body.split(".")[0] || s.title) + ".",
              })),
            ],
          }
        }
        currentStep={shown}
        onSelectStep={(n) => setShown(n)}
        concept={answer.concept || "Root-Cause Learning"}
        rootCause={answer.root_cause || "Foundational Prerequisite Gap"}
        subject={answer.subject || "Computer Science & Engineering"}
      />

      <ol className="steps">
        {answer.steps.slice(0, shown).map((s, i) => (
          <li className="step" key={i}>
            <h3 dangerouslySetInnerHTML={{ __html: renderMathToHTML(s.title) }} />
            <div
              className="step__body"
              style={{ fontSize: "13px", lineHeight: "1.6", color: "var(--ink-2)", marginBottom: "8px" }}
              dangerouslySetInnerHTML={{ __html: renderMathToHTML(s.body) }}
            />
            {s.latex && !s.body.includes(s.latex) && <MathBlock formula={s.latex} />}
            <button
              type="button"
              className="btn-text"
              onClick={() => clarify(i)}
              disabled={more[i] && more[i].loading}
            >
              I am confused here
            </button>
            {more[i] && (
              <div className="step__more" role="status">
                {more[i].loading && "Finding a simpler explanation..."}
                {more[i].text}
                {more[i].error && <span className="field__error">{more[i].error}</span>}
              </div>
            )}
          </li>
        ))}
      </ol>

      {/* Quick Revision & Memorization Support Card */}
      {(answer as any).quick_revision && (
        <div style={{
          marginTop: "24px",
          marginBottom: "16px",
          padding: "16px",
          background: "var(--surface)",
          border: "1px solid var(--rule)",
          borderRadius: "4px"
        }}>
          <div style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderBottom: "1px solid var(--rule)",
            paddingBottom: "8px",
            marginBottom: "12px"
          }}>
            <span style={{
              fontSize: "11px",
              fontFamily: "var(--font-mono, monospace)",
              fontWeight: "bold",
              textTransform: "uppercase",
              letterSpacing: "0.05em",
              color: "var(--signal)",
              display: "flex",
              alignItems: "center",
              gap: "6px"
            }}>
              ⚡ Quick Revision & Memorization Card
            </span>
            <span style={{ fontSize: "10px", fontFamily: "var(--font-mono, monospace)", color: "var(--text-muted)" }}>
              VTU Exam Preparation
            </span>
          </div>

          {(answer as any).quick_revision.keywords && (answer as any).quick_revision.keywords.length > 0 && (
            <div style={{ marginBottom: "12px" }}>
              <div style={{ fontSize: "10px", fontFamily: "var(--font-mono, monospace)", textTransform: "uppercase", color: "var(--text-muted)", marginBottom: "6px" }}>
                Essential Keywords:
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                {(answer as any).quick_revision.keywords.map((kw: string, ki: number) => (
                  <span key={ki} style={{
                    fontSize: "11px",
                    fontFamily: "var(--font-mono, monospace)",
                    background: "var(--paper)",
                    border: "1px solid var(--rule)",
                    padding: "2px 8px",
                    borderRadius: "2px"
                  }}>
                    #{kw}
                  </span>
                ))}
              </div>
            </div>
          )}

          {(answer as any).quick_revision.points && (answer as any).quick_revision.points.length > 0 && (
            <div style={{ marginBottom: "12px" }}>
              <div style={{ fontSize: "10px", fontFamily: "var(--font-mono, monospace)", textTransform: "uppercase", color: "var(--text-muted)", marginBottom: "4px" }}>
                Core Points to Remember:
              </div>
              <ul style={{ listStyleType: "disc", paddingLeft: "20px", fontSize: "12px", lineHeight: "1.6" }}>
                {(answer as any).quick_revision.points.map((pt: string, pi: number) => (
                  <li key={pi}>{pt}</li>
                ))}
              </ul>
            </div>
          )}

          {(answer as any).quick_revision.mnemonic && (
            <div style={{
              background: "rgba(245, 158, 11, 0.08)",
              border: "1px solid rgba(245, 158, 11, 0.3)",
              padding: "10px 12px",
              borderRadius: "4px",
              fontSize: "12px"
            }}>
              <strong style={{ color: "#b45309", marginRight: "6px" }}>💡 Memory Trick:</strong>
              <span>{(answer as any).quick_revision.mnemonic}</span>
            </div>
          )}
        </div>
      )}

      <div className="row">
        {shown < answer.steps.length && (
          <>
            <button
              type="button"
              className="btn btn--sm"
              onClick={() => setShown(shown + 1)}
            >
              Show next step <ArrowRight size={16} />
            </button>
            <button
              type="button"
              className="btn-text"
              onClick={() => setShown(answer.steps.length)}
            >
              Show all steps
            </button>
          </>
        )}
        {canSpeak && (
          <button
            type="button"
            className="btn-text"
            aria-pressed={speaking}
            onClick={toggleSpeak}
          >
            {speaking ? "Stop reading" : "Read aloud"}
          </button>
        )}
        <button
          type="button"
          className="btn-text"
          onClick={pinToNotebook}
          style={{
            color: pinned ? "#10b981" : "var(--red, #c8102e)",
            fontWeight: 500,
          }}
        >
          {pinned ? "✓ Pinned to Smart Notebook" : "📓 Pin to Notebook"}
        </button>
      </div>
    </section>
  );
}

function VoicePanel({ onUse }: { onUse: (t: string) => void }) {
  const [listening, setListening] = useState(false);
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [supported, setSupported] = useState<boolean | null>(null);
  const recRef = useRef<any>(null);

  useEffect(() => {
    const hasSR = Boolean(
      typeof window !== "undefined" &&
        ((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition)
    );
    setSupported(hasSR);

    return () => {
      if (recRef.current) recRef.current.stop();
    };
  }, []);

  if (supported === false) {
    return (
      <div className="state">
        Voice input is not supported in this browser. Try a recent version of Chrome or Edge, or type your question on the Ask tab.
      </div>
    );
  }

  const start = () => {
    setErr("");
    setText("");
    const SR =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return;
    const rec = new SR();
    rec.lang = "en-IN";
    rec.interimResults = true;
    rec.continuous = false;
    rec.onresult = (e: any) =>
      setText(Array.from(e.results).map((r: any) => r[0].transcript).join(" "));
    rec.onerror = (e: any) => {
      setErr(
        e.error === "not-allowed"
          ? "Microphone access was blocked. Allow it in your browser settings to use voice."
          : "Voice input stopped unexpectedly. Try again."
      );
      setListening(false);
    };
    rec.onend = () => setListening(false);
    recRef.current = rec;
    rec.start();
    setListening(true);
  };

  const stop = () => {
    if (recRef.current) recRef.current.stop();
  };

  return (
    <div className="grid" style={{ maxWidth: "40rem" }}>
      <button
        type="button"
        className="mic"
        aria-pressed={listening}
        onClick={listening ? stop : start}
      >
        <Mic size={32} />
        <span className="sr-only">
          {listening ? "Stop listening" : "Start speaking"}
        </span>
      </button>
      <p className="meta">
        {listening ? "Listening. Speak your question." : "Press the microphone and speak your question."}
      </p>
      <p className="meta">
        Your browser may send your audio to its own speech service to turn it into text.
      </p>
      {err && <p className="notice notice--error" role="alert">{err}</p>}
      <div className="field">
        <label htmlFor="voice-text">What I heard</label>
        <textarea
          id="voice-text"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </div>
      <button
        type="button"
        className="btn btn--primary"
        disabled={text.trim().length < 5}
        onClick={() => onUse(text)}
      >
        Ask this question <ArrowRight />
      </button>
    </div>
  );
}

function PdfUploadPanel({
  onAnalyzed,
  marks,
}: {
  onAnalyzed: (solution: any, uploadedFile: File, initialQuestion: string) => void;
  marks: string;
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
    if (prompt.trim()) {
      formData.append("question", prompt.trim());
    }
    if (marks && marks !== "auto") {
      formData.append("marks", marks);
    }

    try {
      const res = await fetch("/api/pdf/analyze", {
        method: "POST",
        body: formData,
      });
      if (!res.ok) {
        const errJson = await res.json();
        throw new Error(errJson.error || "Failed to analyze PDF document.");
      }
      const json = await res.json();
      const data = json.data || json;
      onAnalyzed(data, file, prompt.trim());
    } catch (err: any) {
      setError(err.message || "Failed to analyze PDF.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="voice-panel" style={{ maxWidth: "46rem" }}>
      <p className="meta" style={{ marginBottom: "16px" }}>
        Upload any PDF, lecture notes, textbook chapter, or image. TUTO reads the entire document page-by-page and answers every question strictly from the uploaded PDF with page citations.
      </p>

      {error && <p className="notice notice--error" role="alert">{error}</p>}

      <form onSubmit={handleUpload}>
        <div className="field">
          <label htmlFor="pdf-doc">PDF or Study Material Document</label>
          <input
            id="pdf-doc"
            type="file"
            accept=".pdf,application/pdf,image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp,.txt,.md"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
            style={{
              padding: "16px",
              border: "1px dashed var(--rule, #cfccc7)",
              background: "var(--surface, #fcfcfb)",
              width: "100%",
            }}
          />
          {file && (
            <p className="meta" style={{ marginTop: "8px" }}>
              Selected: <strong>{file.name}</strong> ({(file.size / 1024).toFixed(1)} KB)
            </p>
          )}
        </div>

        <div className="field" style={{ marginTop: "16px" }}>
          <label htmlFor="pdf-focus">Question About This PDF (Leave blank to summarize the entire PDF)</label>
          <input
            id="pdf-focus"
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="e.g. Explain the convergence proof in section 2, or answer question 3 from this PDF"
          />
        </div>

        <div style={{ marginTop: "20px" }}>
          <button
            type="submit"
            className="btn btn--primary"
            disabled={!file || uploading}
          >
            {uploading ? "Reading Entire PDF…" : "Analyze Entire PDF & Answer"} <ArrowRight />
          </button>
        </div>
      </form>
    </div>
  );
}

interface ActivePdfContext {
  fileName: string;
  totalPages: number;
  pages: Array<{ pageNumber: number; text: string }>;
  isScanned: boolean;
  file: File;
}

function mapPdfDataToAnswer(data: any, questionLabel: string) {
  return {
    id: `pdf-${Date.now()}`,
    question: questionLabel,
    isDemo: false,
    isUploadedPdf: true,
    foundInPdf: data.foundInPdf !== false,
    totalPages: data.totalPages || 1,
    model: `PDF Grounded (${data.totalPages || 1} pages)`,
    subject: data.subject,
    concept: data.concept,
    root_cause: data.root_cause,
    spoken_answer: data.spoken_answer || data.summary,
    citations: data.citations || [],
    quick_revision: data.quick_revision,
    estimated_marks_distribution: data.estimated_marks_distribution,
    flowchart: data.flowchart,
    steps: (data.steps || []).map((s: any) => ({
      title: s.page_reference ? `${s.title} (${s.page_reference})` : s.title,
      body: s.explanation,
      latex: s.equation_or_code,
    })),
    analogy: data.analogy,
  };
}

function TutorContent() {
  const [tab, setTab] = useState("ask");
  const [question, setQuestion] = useState("");
  const [subjectCode, setSubjectCode] = useState("");
  const [branch, setBranch] = useState<"CSE" | "CSE-AIML">("CSE");
  const [marks, setMarks] = useState<string>("auto");
  const [answer, setAnswer] = useState<any>(null);
  const [shown, setShown] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [activePdf, setActivePdf] = useState<ActivePdfContext | null>(null);
  const conversationHistoryRef = useRef<Array<{ role: "user" | "assistant"; content: string }>>([]);
  const history = useAsync(() => tutor.history(), []);

  const onPdfAnalyzed = (data: any, uploadedFile: File, initialQuestion: string) => {
    setActivePdf({
      fileName: data.fileName || uploadedFile.name,
      totalPages: data.totalPages || 1,
      pages: Array.isArray(data.pages) ? data.pages : [],
      isScanned: Boolean(data.isScanned),
      file: uploadedFile,
    });

    const label = initialQuestion || `Full PDF Analysis: ${data.fileName || uploadedFile.name}`;
    const mapped = mapPdfDataToAnswer(data, label);
    conversationHistoryRef.current = [
      { role: "user", content: label },
      { role: "assistant", content: mapped.spoken_answer || data.summary || "" },
    ];
    setQuestion(initialQuestion);
    setAnswer(mapped);
    setShown(mapped.steps?.length || 1);
    setTab("ask");
  };

  const ask = async (q?: string) => {
    const text = (q !== undefined ? q : question).trim();
    if (text.length < 3) {
      setError("Write at least a few words so the question is clear.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      let a: any;

      if (activePdf) {
        // Strictly answer from the entire uploaded PDF
        let res: Response;
        if (activePdf.isScanned || activePdf.pages.length === 0) {
          const fd = new FormData();
          fd.append("file", activePdf.file);
          fd.append("question", text);
          if (marks !== "auto") fd.append("marks", marks);
          fd.append("conversation", JSON.stringify(conversationHistoryRef.current));
          res = await fetch("/api/pdf/analyze", { method: "POST", body: fd });
        } else {
          res = await fetch("/api/pdf/analyze", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              fileName: activePdf.fileName,
              totalPages: activePdf.totalPages,
              pages: activePdf.pages,
              question: text,
              marks: marks === "auto" ? "auto" : Number(marks),
              conversation: conversationHistoryRef.current,
            }),
          });
        }

        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(errJson.error || "Failed to answer from uploaded PDF.");
        }
        const json = await res.json();
        a = mapPdfDataToAnswer(json.data || json, text);
      } else {
        a = await tutor.ask({
          question: text,
          marks: marks === "auto" ? undefined : Number(marks),
          subject_code: subjectCode || undefined,
          branch,
          history: conversationHistoryRef.current,
        });
      }

      conversationHistoryRef.current = [
        ...conversationHistoryRef.current,
        { role: "user" as const, content: text },
        { role: "assistant" as const, content: (a as any).spoken_answer || a.steps?.[0]?.body || "" },
      ].slice(-6);

      setQuestion(text);
      setAnswer(a);
      setShown(a.steps ? Math.max(1, a.steps.length) : 1);
      setTab("ask");
      if (!activePdf) history.reload();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const setSamplePrompt = (sampleText: string, sampleSubject: string, sampleMarks: string) => {
    setQuestion(sampleText);
    setSubjectCode(sampleSubject);
    setMarks(sampleMarks);
    ask(sampleText);
  };

  return (
    <>
      <PageHeader
        eyebrow="Student"
        title="Ask, and see *how* the answer is *built.*"
        lead="Answers arrive one step at a time. Grounded in VTU 2022 Scheme textbooks and syllabus with step-by-step reasoning."
      />
      <div className="app-body">
        <Tabs
          idPrefix="tutor"
          label="Tutor modes"
          value={tab}
          onChange={setTab}
          tabs={[
            { id: "ask", label: "Ask" },
            { id: "pdf", label: "Upload PDF" },
            { id: "voice", label: "Voice" },
            { id: "history", label: "History" },
          ]}
        />

        <TabPanel idPrefix="tutor" id="ask" value={tab}>
          {activePdf && (
            <div style={{
              maxWidth: "48rem",
              marginBottom: "16px",
              padding: "12px 16px",
              background: "rgba(16, 185, 129, 0.08)",
              border: "1px solid rgba(16, 185, 129, 0.35)",
              borderRadius: "4px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "12px",
              flexWrap: "wrap",
            }}>
              <div style={{ fontSize: "12px", fontFamily: "var(--font-mono, monospace)", color: "#065f46" }}>
                <strong>📄 PDF Mode Active:</strong> {activePdf.fileName} ({activePdf.totalPages} {activePdf.totalPages === 1 ? "page" : "pages"} loaded) — Answers are strictly grounded in this PDF.
              </div>
              <button
                type="button"
                className="btn-text"
                style={{ fontSize: "11px", color: "#991b1b", textDecoration: "underline" }}
                onClick={() => {
                  setActivePdf(null);
                  conversationHistoryRef.current = [];
                }}
              >
                Clear PDF
              </button>
            </div>
          )}
          <form
            className="form"
            style={{ maxWidth: "48rem" }}
            onSubmit={(e) => {
              e.preventDefault();
              ask();
            }}
          >
            {/* VTU Subject and Marks Options */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "12px", marginBottom: "16px" }}>
              <div className="field">
                <label htmlFor="subject-select" style={{ fontSize: "11px", fontWeight: "bold", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                  VTU Subject
                </label>
                <select
                  id="subject-select"
                  value={subjectCode}
                  onChange={(e) => setSubjectCode(e.target.value)}
                  style={{
                    padding: "8px 10px",
                    background: "var(--surface)",
                    border: "1px solid var(--rule)",
                    borderRadius: "4px",
                    fontSize: "12px",
                    fontFamily: "var(--font-mono, monospace)",
                    width: "100%",
                  }}
                >
                  <option value="">— All Subjects / Auto-Detect —</option>
                  <option value="BMATS101">M1 — Mathematics-I (BMATS101)</option>
                  <option value="BMATS201">M2 — Mathematics-II (BMATS201)</option>
                  <option value="BCS301">M3 — Mathematics for CS (BCS301)</option>
                  <option value="BCS405A">DMS — Discrete Mathematics (BCS405A)</option>
                  <option value="BCS304">DSA — Data Structures (BCS304)</option>
                  <option value="BCS502">CN — Computer Networks (BCS502)</option>
                  <option value="BCS503">TOC — Theory of Computation (BCS503)</option>
                </select>
              </div>

              <div className="field">
                <label htmlFor="marks-select" style={{ fontSize: "11px", fontWeight: "bold", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                  VTU Exam Marks Mode
                </label>
                <select
                  id="marks-select"
                  value={marks}
                  onChange={(e) => setMarks(e.target.value)}
                  style={{
                    padding: "8px 10px",
                    background: "var(--surface)",
                    border: "1px solid var(--rule)",
                    borderRadius: "4px",
                    fontSize: "12px",
                    fontFamily: "var(--font-mono, monospace)",
                    width: "100%",
                  }}
                >
                  <option value="auto">Auto (Infer from Question)</option>
                  <option value="2">2 Marks (Definition / Formula)</option>
                  <option value="5">5 Marks (Core Points / Steps)</option>
                  <option value="6">6 Marks (Detailed Points / Formulas)</option>
                  <option value="8">8 Marks (Detailed / Diagram)</option>
                  <option value="10">10 Marks (Comprehensive / Derivation)</option>
                </select>
              </div>
            </div>

            <div className="field" data-invalid={error ? "true" : "false"}>
              <label htmlFor="q">Your question</label>
              <textarea
                id="q"
                value={question}
                maxLength={600}
                placeholder="e.g. Convert regular expression (01 + 1)* to NFA using Thompson's construction for 8 marks."
                onChange={(e) => setQuestion(e.target.value)}
              />
              <span className="field__hint">
                Type naturally. You can say &ldquo;Explain step by step&rdquo;, &ldquo;Make it shorter&rdquo;, or &ldquo;Give an 8 mark answer&rdquo;.
              </span>
              {error && (
                <span className="field__error" role="alert">
                  {error}
                </span>
              )}
            </div>

            {/* Quick Sample VTU Exam Prompts */}
            <div style={{ marginBottom: "16px" }}>
              <div style={{ fontSize: "10px", fontFamily: "var(--font-mono, monospace)", textTransform: "uppercase", color: "var(--text-muted)", marginBottom: "6px" }}>
                VTU Question Samples:
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                <button
                  type="button"
                  className="btn-text"
                  style={{ fontSize: "11px", padding: "4px 8px", background: "var(--surface)", border: "1px solid var(--rule)", borderRadius: "3px" }}
                  onClick={() => setSamplePrompt("Convert regular expression (01 + 1)* to NFA using Thompson's construction.", "BCS503", "8")}
                >
                  (01 + 1)* to NFA (8M)
                </button>
                <button
                  type="button"
                  className="btn-text"
                  style={{ fontSize: "11px", padding: "4px 8px", background: "var(--surface)", border: "1px solid var(--rule)", borderRadius: "3px" }}
                  onClick={() => setSamplePrompt("Explain Chomsky Normal Form (CNF) and write the conversion steps for 8 marks.", "BCS503", "8")}
                >
                  Chomsky Normal Form (8M)
                </button>
                <button
                  type="button"
                  className="btn-text"
                  style={{ fontSize: "11px", padding: "4px 8px", background: "var(--surface)", border: "1px solid var(--rule)", borderRadius: "3px" }}
                  onClick={() => setSamplePrompt("Explain the seven layers of OSI Reference Model with diagram for 8 marks.", "BCS502", "8")}
                >
                  OSI Model (8M)
                </button>
                <button
                  type="button"
                  className="btn-text"
                  style={{ fontSize: "11px", padding: "4px 8px", background: "var(--surface)", border: "1px solid var(--rule)", borderRadius: "3px" }}
                  onClick={() => setSamplePrompt("Find the eigenvalues and eigenvectors of a 3x3 matrix step by step.", "BMATS101", "8")}
                >
                  Eigenvalues 3x3 (8M)
                </button>
              </div>
            </div>

            <div>
              <button className="btn btn--primary" type="submit" disabled={busy}>
                {busy ? "Working on it" : "Get a step by step answer"} <ArrowRight />
              </button>
            </div>
          </form>
          {busy && <Loading label="Building your answer" />}
          {answer && !busy && (
            <div style={{ marginTop: 32 }}>
              <AnswerView
                key={answer.id}
                answer={answer}
                shown={shown}
                setShown={setShown}
              />
            </div>
          )}
        </TabPanel>

        <TabPanel idPrefix="tutor" id="pdf" value={tab}>
          <PdfUploadPanel onAnalyzed={onPdfAnalyzed} marks={marks} />
        </TabPanel>

        <TabPanel idPrefix="tutor" id="voice" value={tab}>
          <VoicePanel onUse={(t) => ask(t)} />
        </TabPanel>

        <TabPanel idPrefix="tutor" id="history" value={tab}>
          {history.loading && <Loading />}
          {history.error && <ErrorState error={history.error} onRetry={history.reload} />}
          {history.data && history.data.length === 0 && (
            <Empty
              title="No questions yet"
              text="Questions you ask will appear here."
            />
          )}
          {history.data && history.data.length > 0 && (
            <ul className="list" style={{ maxWidth: "46rem" }}>
              {history.data.map((d: any) => (
                <li key={d.id} className="row" style={{ justifyContent: "space-between" }}>
                  <div>
                    <p>{d.question}</p>
                    <p className="meta">{timeAgo(d.createdAt)}</p>
                  </div>
                  <button
                    type="button"
                    className="btn-text"
                    onClick={() => {
                      setQuestion(d.question);
                      setTab("ask");
                    }}
                  >
                    Ask again
                  </button>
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
    <RequireRole role="student">
      <TutorContent />
    </RequireRole>
  );
}
