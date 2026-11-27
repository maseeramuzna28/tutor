"use client";

import { useRef, useState } from "react";
import VoiceMicButton, { MicState } from "@/components/VoiceMicButton";
import MathStepRenderer from "@/components/MathStepRenderer";
import { apiClient } from "@/lib/apiClient";
import { Question } from "@/lib/types";
import { LearningSolveResponse } from "@/lib/types/database";
import {
  Sparkles,
  Volume2,
  CheckCircle,
  Send,
  Edit3,
  Tag,
  AlertCircle,
  Square,
  Lock,
  BookOpen,
  ChevronDown,
  GraduationCap,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { DoubtButton } from "@/components/evil-buttons/DoubtButton";
import { RevealButton } from "@/components/evil-buttons/RevealButton";

const SUBJECT_OPTIONS = [
  { code: "",         label: "— No subject filter (general AI)" },
  { code: "BMATS101", label: "M1 — Mathematics-I (Sem 1)" },
  { code: "BMATS201", label: "M2 — Mathematics-II (Sem 2)" },
  { code: "BCS301",   label: "M3 — Mathematics for CS (Sem 3)" },
  { code: "BCS405A",  label: "DMS — Discrete Maths (Sem 4)" },
  { code: "BCS304",   label: "DSA — Data Structures (Sem 3)" },
  { code: "BCS502",   label: "CN — Computer Networks (Sem 5)" },
  { code: "BCS503",   label: "TOC — Theory of Computation (Sem 5)" },
];

export default function TutorPage() {
  const [micState, setMicState] = useState<MicState>("idle");
  const [transcript, setTranscript] = useState("");
  const [activeQuestion, setActiveQuestion] = useState<Question | null>(null);
  const [isSpeakingAudio, setIsSpeakingAudio] = useState(false);
  const [typedInput, setTypedInput] = useState("");
  const [thinkingStep, setThinkingStep] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [conversationReply, setConversationReply] = useState<{ question: string; response: string } | null>(null);
  const solveInProgressRef = useRef(false);
  const solveAbortRef = useRef<AbortController | null>(null);
  const conversationRef = useRef<{ role: "user" | "assistant"; content: string }[]>([]);

  // RAG selectors — VTU 2022 Scheme
  const [ragBranch, setRagBranch] = useState<"CSE" | "CSE-AIML">("CSE");
  const [ragSubjectCode, setRagSubjectCode] = useState<string>("");  // empty = no RAG
  const [ragMarks, setRagMarks] = useState<"auto" | 2 | 5 | 8 | 10>("auto");
  const [ragCitations, setRagCitations] = useState<{ document_name: string; page_number?: number; subject_code: string }[]>([]);
  const [isGrounded, setIsGrounded] = useState(false);
  const [durationMs, setDurationMs] = useState<number | null>(null);

  const handleConfirmDoubt = async (textToSolve: string) => {
    const questionText = textToSolve.trim();
    if (!questionText) {
      setErrorMessage("No question detected. Please speak clearly or type your question below.");
      setMicState("confirming");
      return;
    }
    if (solveInProgressRef.current) return;

    solveInProgressRef.current = true;
    solveAbortRef.current?.abort();
    solveAbortRef.current = new AbortController();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeakingAudio(false);
    setErrorMessage(null);
    setSaveNotice(null);
    setConversationReply(null);
    setActiveQuestion(null);
    setMicState("thinking");
    setThinkingStep("Sending your question to Gemini…");

    try {
      const solution = await apiClient.solveDoubt(
        questionText,
        conversationRef.current,
        solveAbortRef.current.signal,
        ragSubjectCode
          ? { branch: ragBranch, subject_code: ragSubjectCode, marks: ragMarks }
          : { marks: ragMarks }
      );
      const answerText = solution.response || solution.spoken_answer || "";
      conversationRef.current = [
        ...conversationRef.current,
        { role: "user" as const, content: questionText },
        { role: "assistant" as const, content: answerText },
      ].slice(-6);

      if (solution.intent === "greeting" || solution.intent === "acknowledgement" || solution.intent === "unrelated") {
        setConversationReply({ question: questionText, response: answerText });
        setMicState("speaking");
        playSpokenAnswer(answerText);
        return;
      }

      const learning = solution as unknown as LearningSolveResponse;
      const steps = (learning.steps || []).map((step: any, idx: number) => ({
        step_number: step.step ?? step.step_number ?? (idx + 1),
        title: step.title,
        explanation: step.explanation,
        latex: step.equation_or_code ?? step.latex,
        code: step.code,
      }));
      const generatedQuestion: Question = {
        id: `answer_${Date.now()}`,
        text: questionText,
        spoken_answer: learning.spoken_answer || answerText,
        steps,
        subject: learning.subject || "General Education",
        concept: learning.concept || learning.topic || learning.subject || "Explanation",
        root_cause: learning.root_cause || "",
        visibility: "private",
        resolution_status: "open",
        college: "",
        created_at: new Date().toISOString(),
        marks: (solution as any).marks,
        estimated_marks_distribution: (solution as any).estimated_marks_distribution,
        is_official_marking_scheme: (solution as any).is_official_marking_scheme,
      };
      setDurationMs((solution as any).duration_ms ?? null);
      setActiveQuestion(generatedQuestion);

      // Update RAG grounding state
      setIsGrounded((solution as any).grounded ?? false);
      setRagCitations((solution as any).citations ?? []);

      try {
        const savedQuestion = await apiClient.createPrivateQuestion({
          text: questionText,
          spoken_answer: generatedQuestion.spoken_answer,
          steps,
          concept: generatedQuestion.concept,
          root_cause: generatedQuestion.root_cause,
          subject: generatedQuestion.subject,
        });
        setActiveQuestion((current) =>
          current ? { ...current, id: savedQuestion.id, created_at: savedQuestion.created_at } : current
        );
      } catch (error) {
        setSaveNotice(
          error instanceof Error
            ? `Answer generated, but not saved: ${error.message}`
            : "Answer generated, but it could not be saved. Sign in and try again."
        );
      }

      setMicState("speaking");
      playSpokenAnswer(generatedQuestion.spoken_answer);
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        setMicState("confirming");
      } else {
        setErrorMessage(error instanceof Error ? error.message : "The tutor could not answer this question.");
        setMicState("confirming");
      }
    } finally {
      solveInProgressRef.current = false;
      solveAbortRef.current = null;
      setThinkingStep("");
    }
  };

  const handleStopExecution = () => {
    solveAbortRef.current?.abort();
    stopAudio();
    setThinkingStep("");
    setMicState("confirming");
  };

  const playSpokenAnswer = (text: string) => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "en-IN";
      utterance.rate = 1.0;
      utterance.onstart = () => setIsSpeakingAudio(true);
      utterance.onend = () => {
        setIsSpeakingAudio(false);
        setMicState("idle");
      };
      utterance.onerror = () => {
        setIsSpeakingAudio(false);
        setMicState("idle");
      };
      window.speechSynthesis.speak(utterance);
    } else {
      setTimeout(() => {
        setMicState("idle");
      }, 3500);
    }
  };

  const stopAudio = () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeakingAudio(false);
    setMicState("idle");
  };

  const handlePostAnonymously = async () => {
    if (!activeQuestion) return;
    await apiClient.postAnonymously(activeQuestion.id);
    setActiveQuestion({ ...activeQuestion, visibility: "anonymous" });
  };

  const handleResolutionStatus = async (status: "resolved" | "still_stuck") => {
    if (!activeQuestion) return;
    await apiClient.updateResolution(activeQuestion.id, status);
    setActiveQuestion({ ...activeQuestion, resolution_status: status });
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 mb-16 md:mb-0">
      {/* Header */}
      <div className="mb-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Voice AI Tutor</h1>
            <span className="craft-badge craft-badge-blue">
              All Academic Subjects
            </span>
          </div>
          <p className="text-xs text-slate-600 mt-1">
            Ask by voice or text. Gemini answers questions across subjects, with steps and examples when useful.
          </p>
        </div>

        <RevealButton
          secret="Anonymous Channel • Identity Stripped"
          label="Zero Identity Exposure"
          hiddenLabel="Privacy Guarantee"
          maskedValue="Student • Verified Anonymous"
        />
      </div>

      {/* VTU RAG Subject Selector */}
      <div className="mb-6 flex flex-wrap items-center gap-3 p-4 rounded-xl border border-indigo-100 bg-indigo-50/60">
        <BookOpen className="w-4 h-4 text-indigo-500 flex-shrink-0" />
        <span className="text-xs font-semibold text-indigo-700">VTU 2022 RAG Mode</span>
        {/* Branch selector */}
        <select
          value={ragBranch}
          onChange={(e) => setRagBranch(e.target.value as "CSE" | "CSE-AIML")}
          className="border border-indigo-200 rounded-lg px-2 py-1 text-xs text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-300"
        >
          <option value="CSE">CSE</option>
          <option value="CSE-AIML">CSE-AIML</option>
        </select>
        {/* Subject selector */}
        <select
          value={ragSubjectCode}
          onChange={(e) => { setRagSubjectCode(e.target.value); setRagCitations([]); setIsGrounded(false); }}
          className="border border-indigo-200 rounded-lg px-2 py-1 text-xs text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-300"
        >
          {SUBJECT_OPTIONS.map((opt) => (
            <option key={opt.code} value={opt.code}>{opt.label}</option>
          ))}
        </select>
        {/* Marks selector */}
        <select
          value={ragMarks}
          onChange={(e) => {
            const v = e.target.value;
            setRagMarks(v === "auto" ? "auto" : (Number(v) as 2 | 5 | 8 | 10));
          }}
          className="border border-indigo-200 rounded-lg px-2.5 py-1 text-xs text-slate-700 bg-white font-medium focus:outline-none focus:ring-2 focus:ring-indigo-300"
          title="VTU Examination Marks Target"
        >
          <option value="auto">Auto (Smart Exam Detection)</option>
          <option value="2">2 Marks (Crisp Definition)</option>
          <option value="5">5 Marks (Short Notes / Comparison)</option>
          <option value="8">8 Marks (Architecture & Derivation)</option>
          <option value="10">10 Marks (Full Comprehensive Solution)</option>
        </select>
        {ragSubjectCode
          ? <span className="text-[10px] text-indigo-600 font-medium">● Grounded on VTU material</span>
          : <span className="text-[10px] text-slate-400">Select a subject to ground answers in VTU notes</span>
        }
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left Column: Voice Mic & Inputs */}
        <div className="lg:col-span-5 space-y-5">
          <div className="craft-panel p-6 shadow-sm">
            {/* Voice Mic Button */}
            <VoiceMicButton
              state={micState}
              onStateChange={setMicState}
              transcript={transcript}
              onTranscriptChange={setTranscript}
              onConfirmDoubt={handleConfirmDoubt}
            />

            {/* Thinking Step Indicator */}
            {micState === "thinking" && (
              <div className="mt-4 rounded-xl border border-indigo-200 bg-indigo-50/80 p-3 text-center cube-enter">
                <div className="flex items-center justify-center gap-2 text-xs font-semibold text-indigo-700">
                  <span className="h-2 w-2 rounded-full bg-indigo-600 animate-ping" />
                  <span>{thinkingStep || "Processing with AI…"}</span>
                </div>
                <button
                  onClick={handleStopExecution}
                  className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-red-600 hover:text-red-700 transition-colors"
                >
                  <Square className="h-3 w-3" />
                  <span>Cancel</span>
                </button>
              </div>
            )}

            {errorMessage && (
              <div role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800 cube-enter flex items-start gap-2.5">
                <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                <p>{errorMessage}</p>
              </div>
            )}

            {/* Editable Transcript Card */}
            {(micState === "confirming" || (transcript && micState !== "thinking")) && (
              <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50/80 p-4 cube-enter">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-semibold text-slate-800 flex items-center gap-1.5">
                    <Edit3 className="h-3 w-3 text-indigo-600" />
                    Confirm Transcript
                  </span>
                  <span className="text-[10px] text-slate-500">Edit if needed</span>
                </div>
                <textarea
                  value={transcript}
                  onChange={(e) => setTranscript(e.target.value)}
                  rows={3}
                  className="w-full rounded-lg border border-slate-200 bg-white p-2.5 text-xs text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:outline-none transition-all shadow-xs"
                  placeholder="Your question transcript..."
                />
                <div className="mt-3 flex items-center justify-end gap-2">
                  <button
                    onClick={() => {
                      setTranscript("");
                      setMicState("idle");
                    }}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-all"
                  >
                    Clear
                  </button>
                  <button
                    onClick={() => handleConfirmDoubt(transcript)}
                    disabled={!transcript.trim()}
                    className="evil-btn evil-btn-primary px-4 py-1.5 text-xs font-semibold"
                  >
                    Confirm & Solve &rarr;
                  </button>
                </div>
              </div>
            )}

            {/* Typed Fallback Input */}
            <div className="mt-5 pt-4 border-t border-slate-100">
              <p className="text-[11px] text-slate-600 mb-2 font-medium">Or type your question directly:</p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (typedInput.trim()) {
                    setTranscript(typedInput);
                    handleConfirmDoubt(typedInput);
                    setTypedInput("");
                  }
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={typedInput}
                  onChange={(e) => setTypedInput(e.target.value)}
                  placeholder="Ask any educational question…"
                  className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:outline-none transition-all shadow-xs"
                />
                <button
                  type="submit"
                  disabled={!typedInput.trim() || micState === "thinking"}
                  className="evil-btn evil-btn-secondary px-3 py-2 text-xs"
                >
                  <Send className="h-3.5 w-3.5 text-slate-600" />
                </button>
              </form>
            </div>
          </div>

          {/* Example Prompts */}
          <div className="craft-panel p-4 shadow-sm">
            <p className="text-[11px] font-semibold text-slate-700 uppercase tracking-wider mb-2.5">
              Try any subject
            </p>
            <div className="space-y-2">
              {[
                "Explain photosynthesis in simple words.",
                "What is a binary search tree? Give a Python example.",
                "Solve 2x + 5 = 17 step by step.",
                "What is the difference between a process and a thread in operating systems?",
                "Explain the causes of World War I.",
              ].map((example) => (
                <button
                  key={example}
                  disabled={micState === "thinking"}
                  onClick={() => {
                    setTranscript(example);
                    void handleConfirmDoubt(example);
                  }}
                  className="w-full text-left rounded-lg border border-slate-200 bg-slate-50/60 p-2.5 text-xs text-slate-800 hover:bg-indigo-50/60 hover:border-indigo-200 transition-all disabled:cursor-wait disabled:opacity-60"
                >
                  {example}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: Solution & Derivations */}
        <div className="lg:col-span-7">
          {saveNotice && (
            <div role="status" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              {saveNotice}
            </div>
          )}
          {activeQuestion ? (
            <div className="craft-panel p-6 shadow-md space-y-6 cube-enter">
              {/* Question Header */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="craft-badge craft-badge-blue">
                      <Tag className="h-3 w-3" />
                      {activeQuestion.concept}
                    </span>
                    {activeQuestion.marks && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                        <GraduationCap className="h-3 w-3 text-indigo-600" />
                        {activeQuestion.marks} Marks Format
                      </span>
                    )}
                    {durationMs != null && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 border border-slate-200 px-2 py-0.5 text-[10px] font-mono text-slate-600">
                        <Zap className="h-2.5 w-2.5 text-amber-500" />
                        {(durationMs / 1000).toFixed(1)}s
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-medium text-slate-500">{activeQuestion.subject}</span>
                </div>
                <h3 className="text-base font-bold text-slate-900 tracking-tight">{activeQuestion.text}</h3>
              </div>

              {/* Spoken Answer Audio Card */}
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-4">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-indigo-900 flex items-center gap-1.5">
                    <Volume2 className="h-4 w-4 text-indigo-600" />
                    Gemini&apos;s Answer
                  </span>
                  {isSpeakingAudio ? (
                    <button
                      onClick={stopAudio}
                      className="rounded-lg border border-red-200 bg-red-100 px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-200 transition-all"
                    >
                      Stop Audio
                    </button>
                  ) : (
                    <button
                      onClick={() => playSpokenAnswer(activeQuestion.spoken_answer)}
                      className="rounded-lg border border-indigo-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50 shadow-xs transition-all"
                    >
                      Replay Voice
                    </button>
                  )}
                </div>
                <p className="whitespace-pre-wrap text-xs text-indigo-950 leading-relaxed">
                  {activeQuestion.spoken_answer}
                </p>
              </div>

              {/* Estimated Marks Distribution Structure */}
              {activeQuestion.estimated_marks_distribution && activeQuestion.estimated_marks_distribution.length > 0 && (
                <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-3.5 text-xs cube-enter">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-semibold text-indigo-900 flex items-center gap-1.5">
                      <GraduationCap className="w-3.5 h-3.5 text-indigo-600" />
                      {activeQuestion.is_official_marking_scheme ? "Official Marking Scheme" : "Estimated Answer Structure"}
                    </span>
                    <span className="text-[10px] font-medium text-slate-500 bg-white/80 border border-indigo-100 px-2 py-0.5 rounded-full">
                      {activeQuestion.is_official_marking_scheme ? "VTU Official" : "Estimated Guide"}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-1">
                    {activeQuestion.estimated_marks_distribution.map((item, idx) => (
                      <div key={idx} className="flex items-center justify-between p-2 rounded-lg bg-white border border-indigo-100 shadow-2xs">
                        <span className="text-slate-700 font-medium truncate text-[11px]">{item.section}</span>
                        <span className="ml-2 font-mono font-bold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded text-[10px] shrink-0 border border-indigo-100">
                          {item.marks} {item.marks === 1 ? "mark" : "marks"}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Conceptual Mechanism Identified */}
              {activeQuestion.root_cause && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3.5 text-xs">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-amber-800">
                    Helpful Background
                  </p>
                  <p className="text-slate-700 mt-1 leading-relaxed">{activeQuestion.root_cause}</p>
                </div>
              )}

              {/* Step-by-Step KaTeX Math Equations */}
              {activeQuestion.steps.length > 0 && (
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-3">
                    Explanation steps:
                  </h4>
                  <MathStepRenderer steps={activeQuestion.steps} />
                </div>
              )}

              {/* RAG: Abstention notice */}
              {(activeQuestion as any).abstained && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 flex items-start gap-2 cube-enter">
                  <AlertCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>Could not find this in uploaded VTU material. The answer above is general knowledge and may not match your syllabus.</span>
                </div>
              )}

              {/* RAG: Citations block */}
              {isGrounded && ragCitations.length > 0 && (
                <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/60 space-y-1.5 cube-enter">
                  <p className="text-[11px] font-semibold text-emerald-700 flex items-center gap-1.5">
                    <CheckCircle className="w-3.5 h-3.5" /> Grounded in VTU Material
                  </p>
                  {ragCitations.map((c, i) => (
                    <p key={i} className="text-[10px] text-emerald-600">
                      📄 {c.document_name}{c.page_number ? ` · p.${c.page_number}` : ""} · {c.subject_code}
                    </p>
                  ))}
                </div>
              )}

              {/* Privacy Choice: Post Anonymously */}
              <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-4">
                {activeQuestion.visibility === "private" ? (
                  <div className="flex items-center gap-3 w-full sm:w-auto">
                    <DoubtButton
                      label="Post Anonymously to Feed (+5 pts)"
                      confirmations={[
                        "Share with students? Institutional tag will attach.",
                        "Confirm Anonymity: Your personal name and ID remain stripped.",
                      ]}
                      successLabel="Posted Anonymously (+5 pts)"
                      onConfirm={handlePostAnonymously}
                    />
                    <span className="text-[11px] text-slate-500 font-medium flex items-center gap-1">
                      <Lock className="h-3 w-3 text-indigo-600" />
                      Saved Privately
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 text-xs text-emerald-700 font-semibold">
                    <CheckCircle className="h-4 w-4 text-emerald-600" />
                    <span>Posted Anonymously (+5 pts)</span>
                  </div>
                )}

                {/* Resolution buttons */}
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleResolutionStatus("resolved")}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold border transition-all ${
                      activeQuestion.resolution_status === "resolved"
                        ? "bg-emerald-100 text-emerald-800 border-emerald-300"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    Resolved ✓
                  </button>
                  <button
                    onClick={() => handleResolutionStatus("still_stuck")}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold border transition-all ${
                      activeQuestion.resolution_status === "still_stuck"
                        ? "bg-amber-100 text-amber-800 border-amber-300"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    Still Stuck
                  </button>
                </div>
              </div>

              {/* Still Stuck Redirect */}
              {activeQuestion.resolution_status === "still_stuck" && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 cube-enter">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-bold text-amber-950">Need peer perspectives?</p>
                      <p className="text-[11px] text-amber-800 mt-0.5">
                        Your doubt is logged into the instructor confusion telemetry. Explore answers from other students:
                      </p>
                    </div>
                    <Link
                      href={`/feed?subject=${encodeURIComponent(activeQuestion.subject)}`}
                      className="evil-btn evil-btn-amber px-3 py-1.5 text-xs font-semibold shrink-0 ml-4"
                    >
                      <span>Community Feed &rarr;</span>
                    </Link>
                  </div>
                </div>
              )}
            </div>
          ) : conversationReply ? (
            <div className="craft-panel p-6 shadow-md space-y-4 cube-enter">
              <p className="text-xs font-semibold text-slate-500">{conversationReply.question}</p>
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold text-indigo-900">Tutor response</span>
                  <button
                    onClick={() => playSpokenAnswer(conversationReply.response)}
                    className="rounded-lg border border-indigo-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50"
                  >
                    Replay voice
                  </button>
                </div>
                <p className="whitespace-pre-wrap text-xs leading-relaxed text-indigo-950">
                  {conversationReply.response}
                </p>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center craft-panel p-12 text-center h-full min-h-[440px] shadow-sm">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-600 mb-4">
                <Sparkles className="h-6 w-6" />
              </div>
              <h3 className="text-base font-semibold text-slate-900">No Active Question</h3>
              <p className="text-xs text-slate-500 max-w-sm mt-1 leading-relaxed">
                Ask an educational question in any subject by voice or text. Gemini will provide an answer and useful steps when appropriate.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
