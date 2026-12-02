"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import PageHeader from "@/components/ui/PageHeader";
import Tabs, { TabPanel } from "@/components/ui/Tabs";
import RequireRole from "@/components/App/RequireRole";
import { useRole } from "@/context/RoleContext";
import { Loading, ErrorState, Empty } from "@/components/ui/States";
import { ArrowRight } from "@/components/Icons";
import { timeAgo } from "@/utils/format";

const SUBJECT_OPTIONS = [
  { code: "", label: "All Subjects" },
  { code: "BMATS101", label: "BMATS101 · Engineering Mathematics M1" },
  { code: "BMATS201", label: "BMATS201 · Engineering Mathematics M2" },
  { code: "BCS301", label: "BCS301 · Engineering Mathematics M3" },
  { code: "BMATS401", label: "BMATS401 · Engineering Mathematics M4" },
  { code: "BCS304", label: "BCS304 · Data Structures & Algorithms" },
  { code: "BCS405A", label: "BCS405A · Discrete Mathematical Structures" },
  { code: "BCS502", label: "BCS502 · Computer Networks" },
  { code: "BCS503", label: "BCS503 · Theory of Computation" },
];

function RushHoursContent() {
  const { role } = useRole();
  const isFaculty = role === "faculty";

  const [tab, setTab] = useState<"pyq" | "most_appeared" | "faculty_important" | "mock_test">("pyq");
  const [subject, setSubject] = useState("");
  const [semester, setSemester] = useState("all");
  const [moduleNum, setModuleNum] = useState("all");
  const [examYear, setExamYear] = useState("all");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [data, setData] = useState<{
    pyqs: any[];
    mostAppeared: any[];
    facultyImportantQuestions: any[];
    papers: any[];
  }>({ pyqs: [], mostAppeared: [], facultyImportantQuestions: [], papers: [] });

  // Faculty Important Question Form
  const [impSubj, setImpSubj] = useState("BCS503");
  const [impSem, setImpSem] = useState("5");
  const [impMod, setImpMod] = useState("1");
  const [impQuestion, setImpQuestion] = useState("");
  const [impExplanation, setImpExplanation] = useState("");
  const [impBusy, setImpBusy] = useState(false);

  // Faculty PYQ Upload
  const [pyqFile, setPyqFile] = useState<File | null>(null);
  const [pyqYear, setPyqYear] = useState("Dec 2024");
  const [pyqSubj, setPyqSubj] = useState("BCS503");
  const [pyqUploadBusy, setPyqUploadBusy] = useState(false);
  const [pyqMsg, setPyqMsg] = useState("");

  // Mock Test State
  const [testSubj, setTestSubj] = useState("BCS503");
  const [testMod, setTestMod] = useState("all");
  const [testMode, setTestMode] = useState<"practice" | "timed">("practice");
  const [testQuestions, setTestQuestions] = useState<any[]>([]);
  const [attempts, setAttempts] = useState<any[]>([]);
  const [testActive, setTestActive] = useState(false);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>({});
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [testResult, setTestResult] = useState<any | null>(null);
  const [testLoading, setTestLoading] = useState(false);

  // Faculty Add MCQ Form
  const [mcqText, setMcqText] = useState("");
  const [mcqOpts, setMcqOpts] = useState(["", "", "", ""]);
  const [mcqCorrect, setMcqCorrect] = useState(0);
  const [mcqExp, setMcqExp] = useState("");
  const [mcqBusy, setMcqBusy] = useState(false);

  const loadRushHours = async () => {
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams();
      if (subject) qs.set("subject", subject);
      if (semester !== "all") qs.set("semester", semester);
      if (moduleNum !== "all") qs.set("module", moduleNum);
      if (examYear !== "all") qs.set("year", examYear);

      const res = await fetch(`/api/rush-hours?${qs.toString()}`, { credentials: "include" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load Rush Hours.");
      setData(json.data || json);
    } catch (err: any) {
      setError(err.message || "Error loading data.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRushHours();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subject, semester, moduleNum, examYear]);

  const loadAttemptsOnly = async () => {
    try {
      const res = await fetch(`/api/mock-tests?subject=${testSubj}&module=${testMod}`, { credentials: "include" });
      if (res.ok) {
        const json = await res.json();
        const payload = json.data || json;
        setAttempts(payload.attempts || []);
      }
    } catch {}
  };

  useEffect(() => {
    if (tab === "mock_test") {
      loadAttemptsOnly();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, testSubj]);

  // Timer for timed mock tests
  useEffect(() => {
    if (!testActive || testMode !== "timed" || secondsLeft <= 0) return;
    const t = setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          clearInterval(t);
          submitMockTest();
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [testActive, testMode, secondsLeft]);

  const startMockTest = async () => {
    setTestLoading(true);
    setTestResult(null);
    setSelectedAnswers({});
    setCurrentIdx(0);
    try {
      const res = await fetch(
        `/api/mock-tests?subject=${encodeURIComponent(testSubj)}&module=${testMod}&randomize=true&limit=10`,
        { credentials: "include" }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load questions.");
      const payload = json.data || json;
      setTestQuestions(payload.questions || []);
      setAttempts(payload.attempts || []);
      if ((payload.questions || []).length > 0) {
        setTestActive(true);
        setSecondsLeft(testMode === "timed" ? payload.questions.length * 60 : 0);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setTestLoading(false);
    }
  };

  const submitMockTest = async () => {
    if (testQuestions.length === 0) return;
    setTestLoading(true);
    setTestActive(false);
    try {
      const answers = testQuestions.map((q) => ({
        questionId: q.id,
        selectedIndex: selectedAnswers[q.id] ?? -1,
      }));
      const res = await fetch("/api/mock-tests/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          subject_code: testSubj || "VTU",
          module_number: testMod === "all" ? null : Number(testMod),
          mode: testMode,
          answers,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to submit mock test.");
      setTestResult(json.data || json);
      loadAttemptsOnly();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("tuto:notifications-changed"));
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setTestLoading(false);
    }
  };

  const publishImportantQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (impQuestion.trim().length < 10) return;
    setImpBusy(true);
    try {
      const res = await fetch("/api/rush-hours", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          subject_code: impSubj,
          semester: Number(impSem),
          module_number: Number(impMod),
          question_text: impQuestion.trim(),
          explanation: impExplanation.trim() || null,
          is_published: true,
        }),
      });
      if (!res.ok) {
        const j = await res.json();
        throw new Error(j.error || "Failed to publish.");
      }
      setImpQuestion("");
      setImpExplanation("");
      loadRushHours();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setImpBusy(false);
    }
  };

  const deleteImportantQuestion = async (id: string) => {
    await fetch(`/api/rush-hours/important/${id}`, { method: "DELETE", credentials: "include" });
    loadRushHours();
  };

  const handleUploadPyqPaper = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pyqFile) return;
    setPyqUploadBusy(true);
    setPyqMsg("");
    try {
      const fd = new FormData();
      fd.append("file", pyqFile);
      fd.append("subject", pyqSubj);
      fd.append("exam_year", pyqYear);
      const res = await fetch("/api/rush-hours/extract", { method: "POST", body: fd, credentials: "include" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Upload failed.");
      const payload = json.data || json;
      setPyqMsg(`Imported ${payload.importedCount} questions from ${pyqFile.name}.`);
      setPyqFile(null);
      loadRushHours();
    } catch (err: any) {
      setPyqMsg(err.message);
    } finally {
      setPyqUploadBusy(false);
    }
  };

  const handleAddMcq = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mcqText.trim().length < 8 || mcqOpts.some((o) => !o.trim())) return;
    setMcqBusy(true);
    try {
      const res = await fetch("/api/mock-tests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          subject_code: testSubj || "BCS503",
          module_number: testMod === "all" ? 1 : Number(testMod),
          question_text: mcqText.trim(),
          options: mcqOpts.map((o) => o.trim()),
          correct_index: mcqCorrect,
          explanation: mcqExp.trim(),
        }),
      });
      if (!res.ok) {
        const j = await res.json();
        throw new Error(j.error || "Failed to add MCQ.");
      }
      setMcqText("");
      setMcqOpts(["", "", "", ""]);
      setMcqExp("");
      startMockTest();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setMcqBusy(false);
    }
  };

  const activeMcq = testQuestions[currentIdx];

  return (
    <>
      <PageHeader
        eyebrow="VTU Examination Preparation"
        title="RUSH *HOURS.*"
        lead="Previous year questions, most frequent topics, faculty-important questions, and timed MCQ mock tests."
      />

      <div className="app-body" style={{ maxWidth: 1120, margin: "0 auto" }}>
        <Tabs
          idPrefix="rh"
          label="RUSH HOURS sub-features"
          value={tab}
          onChange={(v) => setTab(v as any)}
          tabs={[
            { id: "pyq", label: "PYQ" },
            { id: "most_appeared", label: "Most Frequent" },
            { id: "faculty_important", label: "Faculty Important" },
            { id: "mock_test", label: "Mock Tests" },
          ]}
        />

        {/* Shared Filter Bar for Layers 1-3 */}
        {tab !== "mock_test" && (
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 20 }}>
            <select value={subject} onChange={(e) => setSubject(e.target.value)} style={{ padding: "8px 10px", border: "1px solid var(--rule)" }}>
              {SUBJECT_OPTIONS.map((s) => (
                <option key={s.code} value={s.code}>{s.label}</option>
              ))}
            </select>
            <select value={semester} onChange={(e) => setSemester(e.target.value)} style={{ padding: "8px 10px", border: "1px solid var(--rule)" }}>
              <option value="all">All Semesters</option>
              {[1, 2, 3, 4, 5].map((s) => (
                <option key={s} value={String(s)}>Semester {s}</option>
              ))}
            </select>
            <select value={moduleNum} onChange={(e) => setModuleNum(e.target.value)} style={{ padding: "8px 10px", border: "1px solid var(--rule)" }}>
              <option value="all">All Modules (1–5)</option>
              {[1, 2, 3, 4, 5].map((m) => (
                <option key={m} value={String(m)}>Module {m}</option>
              ))}
            </select>
            <select value={examYear} onChange={(e) => setExamYear(e.target.value)} style={{ padding: "8px 10px", border: "1px solid var(--rule)" }}>
              <option value="all">All Years</option>
              <option value="2024">2024</option>
              <option value="2023">2023</option>
              <option value="2022">2022</option>
            </select>
          </div>
        )}

        {error && <ErrorState error={{ message: error }} onRetry={loadRushHours} />}

        {/* LAYER 1: PYQs */}
        <TabPanel idPrefix="rh" id="pyq" value={tab}>
          {isFaculty && (
            <form onSubmit={handleUploadPyqPaper} style={{ marginBottom: 24, padding: 16, background: "var(--surface, #fcfcfb)", border: "1px solid var(--rule)" }}>
              <h3 style={{ fontSize: 15, fontWeight: 700, margin: "0 0 10px 0" }}>Faculty: Import VTU PYQ Paper (PDF / Image)</h3>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                <select value={pyqSubj} onChange={(e) => setPyqSubj(e.target.value)} style={{ padding: "7px 10px", border: "1px solid var(--rule)" }}>
                  {SUBJECT_OPTIONS.filter((s) => s.code).map((s) => (
                    <option key={s.code} value={s.code}>{s.code}</option>
                  ))}
                </select>
                <input type="text" value={pyqYear} onChange={(e) => setPyqYear(e.target.value)} placeholder="Exam Year" style={{ padding: "7px 10px", border: "1px solid var(--rule)", width: 120 }} />
                <input type="file" accept=".pdf,.png,.jpg,.jpeg" onChange={(e) => setPyqFile(e.target.files?.[0] || null)} />
                <button type="submit" className="btn btn--primary btn--sm" disabled={!pyqFile || pyqUploadBusy}>
                  {pyqUploadBusy ? "Extracting…" : "Extract & Publish"}
                </button>
              </div>
              {pyqMsg && <p className="meta" style={{ marginTop: 8 }}>{pyqMsg}</p>}
            </form>
          )}

          {loading ? <Loading /> : data.pyqs.length === 0 ? (
            <Empty title="No PYQs found for this filter" text="Faculty can upload VTU previous year papers above, or adjust your subject/module filters." />
          ) : (
            <ul style={{ listStyle: "none", padding: 0, margin: 0, borderTop: "1px solid var(--rule)" }}>
              {data.pyqs.map((q: any) => (
                <li key={q.id} style={{ padding: "14px 4px", borderBottom: "1px solid var(--rule)" }}>
                  <p className="meta" style={{ marginBottom: 4 }}>
                    <span className="tag" style={{ marginRight: 8 }}>{q.subject_code} · M{q.module_number} · {q.marks}M</span>
                    Sem {q.semester} · Year: {q.exam_year}
                  </p>
                  <p style={{ margin: "0 0 10px 0", fontSize: 15, fontWeight: 500 }}>{q.question_text}</p>
                  <Link
                    href={`/app/tutor?q=${encodeURIComponent(q.question_text)}&subject=${q.subject_code}`}
                    className="btn-text"
                    style={{ fontSize: 13 }}
                  >
                    Practice in AI Tutor <ArrowRight size={12} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </TabPanel>

        {/* LAYER 2: MOST APPEARED */}
        <TabPanel idPrefix="rh" id="most_appeared" value={tab}>
          {loading ? <Loading /> : data.mostAppeared.length === 0 ? (
            <Empty title="No repeated question clusters yet" text="As PYQ papers are added, repeated questions and their exact appearance counts are computed automatically." />
          ) : (
            <ul style={{ listStyle: "none", padding: 0, margin: 0, borderTop: "1px solid var(--rule)" }}>
              {data.mostAppeared.map((g: any) => (
                <li key={g.clusterKey} style={{ padding: "14px 4px", borderBottom: "1px solid var(--rule)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 6 }}>
                    <span className="tag" style={{ background: "rgba(200,16,46,0.1)", color: "var(--signal, #c8102e)" }}>
                      Appeared {g.occurrenceCount} {g.occurrenceCount === 1 ? "time" : "times"}
                    </span>
                    <span className="meta">
                      {g.subject_code} · Module {g.module_number} · Years: {g.yearsAppeared.join(", ")}
                    </span>
                  </div>
                  <p style={{ margin: "0 0 10px 0", fontSize: 15, fontWeight: 500 }}>{g.representativeQuestion}</p>
                  <Link
                    href={`/app/tutor?q=${encodeURIComponent(g.representativeQuestion)}&subject=${g.subject_code}`}
                    className="btn-text"
                    style={{ fontSize: 13 }}
                  >
                    Study Step-by-Step in AI Tutor <ArrowRight size={12} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </TabPanel>

        {/* LAYER 3: FACULTY IMPORTANT QUESTIONS */}
        <TabPanel idPrefix="rh" id="faculty_important" value={tab}>
          {isFaculty && (
            <form onSubmit={publishImportantQuestion} className="form" style={{ marginBottom: 24, padding: 18, background: "var(--surface, #fcfcfb)", border: "1px solid var(--rule)" }}>
              <h3 style={{ fontSize: 16, fontWeight: 700, margin: "0 0 12px 0" }}>Publish Important Question to Students</h3>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 10 }}>
                <div className="field">
                  <label>Subject</label>
                  <select value={impSubj} onChange={(e) => setImpSubj(e.target.value)}>
                    {SUBJECT_OPTIONS.filter((s) => s.code).map((s) => (
                      <option key={s.code} value={s.code}>{s.code}</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>Semester</label>
                  <select value={impSem} onChange={(e) => setImpSem(e.target.value)}>
                    {[1, 2, 3, 4, 5].map((s) => <option key={s} value={String(s)}>Sem {s}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label>Module</label>
                  <select value={impMod} onChange={(e) => setImpMod(e.target.value)}>
                    {[1, 2, 3, 4, 5].map((m) => <option key={m} value={String(m)}>Module {m}</option>)}
                  </select>
                </div>
              </div>
              <div className="field" style={{ marginTop: 10 }}>
                <label>Question</label>
                <textarea value={impQuestion} onChange={(e) => setImpQuestion(e.target.value)} placeholder="Enter important examination question..." />
              </div>
              <div className="field" style={{ marginTop: 10 }}>
                <label>Faculty Explanation / Reference Notes (optional)</label>
                <textarea value={impExplanation} onChange={(e) => setImpExplanation(e.target.value)} placeholder="Key points students must include in the exam..." />
              </div>
              <button type="submit" className="btn btn--primary btn--sm" style={{ marginTop: 12 }} disabled={impBusy || impQuestion.trim().length < 10}>
                {impBusy ? "Publishing…" : "Publish to RUSH HOURS"}
              </button>
            </form>
          )}

          {loading ? <Loading /> : data.facultyImportantQuestions.length === 0 ? (
            <Empty title="No faculty important questions published yet" text="Important questions published by faculty appear here immediately." />
          ) : (
            <ul style={{ listStyle: "none", padding: 0, margin: 0, borderTop: "1px solid var(--rule)" }}>
              {data.facultyImportantQuestions.map((q: any) => (
                <li key={q.id} style={{ padding: "14px 4px", borderBottom: "1px solid var(--rule)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                    <span className="tag">Faculty Pick · {q.subject_code} · M{q.module_number}</span>
                    {isFaculty && (
                      <button type="button" className="btn-text" style={{ color: "var(--signal)", fontSize: 12 }} onClick={() => deleteImportantQuestion(q.id)}>
                        Delete
                      </button>
                    )}
                  </div>
                  <p style={{ margin: "0 0 6px 0", fontSize: 15, fontWeight: 600 }}>{q.question_text}</p>
                  {q.explanation && <p className="meta" style={{ margin: "0 0 8px 0" }}>{q.explanation}</p>}
                  <Link
                    href={`/app/tutor?q=${encodeURIComponent(q.question_text)}&subject=${q.subject_code}`}
                    className="btn-text"
                    style={{ fontSize: 13 }}
                  >
                    Learn Answer in AI Tutor <ArrowRight size={12} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </TabPanel>

        {/* MCQ MOCK TESTS */}
        <TabPanel idPrefix="rh" id="mock_test" value={tab}>
          {isFaculty && (
            <form onSubmit={handleAddMcq} className="form" style={{ marginBottom: 24, padding: 18, background: "var(--surface, #fcfcfb)", border: "1px solid var(--rule)" }}>
              <h3 style={{ fontSize: 16, fontWeight: 700, margin: "0 0 12px 0" }}>Faculty: Add Verified MCQ to Question Bank</h3>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
                <select value={testSubj} onChange={(e) => setTestSubj(e.target.value)} style={{ padding: "7px 10px", border: "1px solid var(--rule)" }}>
                  {SUBJECT_OPTIONS.filter((s) => s.code).map((s) => <option key={s.code} value={s.code}>{s.code}</option>)}
                </select>
                <select value={testMod} onChange={(e) => setTestMod(e.target.value)} style={{ padding: "7px 10px", border: "1px solid var(--rule)" }}>
                  {[1, 2, 3, 4, 5].map((m) => <option key={m} value={String(m)}>Module {m}</option>)}
                </select>
              </div>
              <input type="text" value={mcqText} onChange={(e) => setMcqText(e.target.value)} placeholder="MCQ Question statement" style={{ width: "100%", padding: "8px 10px", border: "1px solid var(--rule)", marginBottom: 8 }} />
              <div className="form-grid-2" style={{ gap: 8, marginBottom: 8 }}>
                {mcqOpts.map((opt, idx) => (
                  <input
                    key={idx}
                    type="text"
                    value={opt}
                    onChange={(e) => setMcqOpts((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))}
                    placeholder={`Option ${String.fromCharCode(65 + idx)}`}
                    style={{ padding: "7px 10px", border: "1px solid var(--rule)" }}
                  />
                ))}
              </div>
              <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                <label style={{ fontSize: 12 }}>Correct Option:</label>
                <select value={mcqCorrect} onChange={(e) => setMcqCorrect(Number(e.target.value))} style={{ padding: "6px 10px", border: "1px solid var(--rule)" }}>
                  {[0, 1, 2, 3].map((i) => <option key={i} value={i}>Option {String.fromCharCode(65 + i)}</option>)}
                </select>
                <input type="text" value={mcqExp} onChange={(e) => setMcqExp(e.target.value)} placeholder="Explanation shown after submission" style={{ flex: 1, padding: "7px 10px", border: "1px solid var(--rule)" }} />
                <button type="submit" className="btn btn--primary btn--sm" disabled={mcqBusy}>
                  {mcqBusy ? "Saving…" : "Save MCQ"}
                </button>
              </div>
            </form>
          )}

          {/* Student Test Configurator */}
          {!testActive && (
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center", marginBottom: 24 }}>
              <select value={testSubj} onChange={(e) => setTestSubj(e.target.value)} style={{ padding: "8px 10px", border: "1px solid var(--rule)" }}>
                {SUBJECT_OPTIONS.filter((s) => s.code).map((s) => (
                  <option key={s.code} value={s.code}>{s.label}</option>
                ))}
              </select>
              <select value={testMod} onChange={(e) => setTestMod(e.target.value)} style={{ padding: "8px 10px", border: "1px solid var(--rule)" }}>
                <option value="all">All Modules</option>
                {[1, 2, 3, 4, 5].map((m) => <option key={m} value={String(m)}>Module {m}</option>)}
              </select>
              <select value={testMode} onChange={(e) => setTestMode(e.target.value as any)} style={{ padding: "8px 10px", border: "1px solid var(--rule)" }}>
                <option value="practice">Practice Mode (Untimed)</option>
                <option value="timed">Timed Exam Mode</option>
              </select>
              <button type="button" className="btn btn--primary btn--sm" onClick={startMockTest} disabled={testLoading}>
                {testLoading ? "Loading MCQs…" : "Start MCQ Mock Test"} <ArrowRight size={14} />
              </button>
            </div>
          )}

          {/* Active MCQ Test Runner */}
          {testActive && activeMcq && (
            <div style={{ maxWidth: "46rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, paddingBottom: 10, borderBottom: "1px solid var(--rule)" }}>
                <span className="meta">
                  Question {currentIdx + 1} of {testQuestions.length} · {activeMcq.subject_code} Module {activeMcq.module_number}
                </span>
                {testMode === "timed" && (
                  <span style={{ fontFamily: "var(--font-mono, monospace)", fontWeight: 700, color: "var(--signal, #c8102e)" }}>
                    Time Left: {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, "0")}
                  </span>
                )}
              </div>

              <h3 style={{ fontSize: 18, fontWeight: 600, marginBottom: 16, lineHeight: 1.45 }}>
                {activeMcq.question_text}
              </h3>

              <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 20 }}>
                {(activeMcq.options || []).map((opt: string, optIdx: number) => {
                  const chosen = selectedAnswers[activeMcq.id] === optIdx;
                  return (
                    <button
                      key={optIdx}
                      type="button"
                      onClick={() => setSelectedAnswers((prev) => ({ ...prev, [activeMcq.id]: optIdx }))}
                      style={{
                        textAlign: "left",
                        padding: "12px 16px",
                        border: chosen ? "2px solid var(--ink, #14100f)" : "1px solid var(--rule, #cfccc7)",
                        background: chosen ? "var(--surface, #fcfcfb)" : "#fff",
                        borderRadius: 4,
                        fontSize: 14,
                        fontWeight: chosen ? 600 : 400,
                        cursor: "pointer",
                      }}
                    >
                      <strong style={{ marginRight: 10 }}>{String.fromCharCode(65 + optIdx)}.</strong>
                      {opt}
                    </button>
                  );
                })}
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                <button
                  type="button"
                  className="btn btn--sm"
                  disabled={currentIdx === 0}
                  onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                >
                  Previous
                </button>

                {currentIdx + 1 < testQuestions.length ? (
                  <button
                    type="button"
                    className="btn btn--primary btn--sm"
                    onClick={() => setCurrentIdx((i) => Math.min(testQuestions.length - 1, i + 1))}
                  >
                    Next Question <ArrowRight size={14} />
                  </button>
                ) : (
                  <button type="button" className="btn btn--primary btn--sm" onClick={submitMockTest} disabled={testLoading}>
                    Submit Mock Test
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Submitted Test Results */}
          {testResult && !testActive && (
            <div style={{ maxWidth: "48rem", marginBottom: 28 }}>
              <div style={{ padding: "16px 20px", background: "var(--surface, #fcfcfb)", borderLeft: "4px solid var(--ink, #14100f)", marginBottom: 20 }}>
                <h3 style={{ margin: "0 0 6px 0", fontSize: 20 }}>
                  Score: {testResult.correctCount} / {testResult.totalQuestions} ({testResult.percentage}%)
                </h3>
                <p className="meta" style={{ margin: 0 }}>
                  Points Awarded: +{testResult.pointsAwarded} pts (Saved to your academic ledger)
                </p>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                {(testResult.results || []).map((r: any, idx: number) => (
                  <div key={r.questionId} style={{ paddingBottom: 14, borderBottom: "1px solid var(--rule)" }}>
                    <p style={{ margin: "0 0 4px 0", fontWeight: 600 }}>
                      {idx + 1}. {r.question_text}{" "}
                      <span className="tag" style={{ marginLeft: 8, color: r.isCorrect ? "#065f46" : "#991b1b" }}>
                        {r.isCorrect ? "Correct" : "Incorrect"}
                      </span>
                    </p>
                    <p className="meta" style={{ margin: "2px 0" }}>
                      Your Answer: {r.selectedIndex >= 0 ? r.options[r.selectedIndex] : "Unanswered"} · Correct Answer: {r.options[r.correctIndex]}
                    </p>
                    {r.explanation && <p style={{ margin: "6px 0 0 0", fontSize: 13 }}>{r.explanation}</p>}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Previous Saved Attempts */}
          {attempts.length > 0 && !testActive && (
            <div style={{ marginTop: 28 }}>
              <h3 style={{ fontSize: 16, fontWeight: 700, marginBottom: 10 }}>Your Recent Test Attempts</h3>
              <ul style={{ listStyle: "none", padding: 0, margin: 0, borderTop: "1px solid var(--rule)" }}>
                {attempts.map((a: any) => (
                  <li key={a.id} style={{ display: "flex", justifyContent: "space-between", padding: "8px 4px", borderBottom: "1px solid var(--rule)", fontSize: 13 }}>
                    <span>
                      <strong>{a.subject_code}</strong> ({a.mode}) — {a.correct_count}/{a.total_questions} ({a.percentage}%)
                    </span>
                    <span className="meta">+{a.score_points} pts · {timeAgo(a.created_at)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </TabPanel>
      </div>
    </>
  );
}

export default function RushHoursPage() {
  return (
    <RequireRole role={["student", "faculty"]}>
      <RushHoursContent />
    </RequireRole>
  );
}
