"use client";

import { useState } from "react";
import Link from "next/link";
import PageHeader from "@/components/ui/PageHeader";
import RequireRole from "@/components/App/RequireRole";
import { ArrowRight, Check } from "@/components/Icons";
import TutoLoader from "@/components/TutoLoader";
import { MathBlock } from "@/components/ui/VisualFlowchart";

interface PYQQuestion {
  id: string;
  subjectCode: string;
  subjectName: string;
  module: number;
  marks: number;
  questionText: string;
  frequency: number;
  yearsAppeared: string[];
  bloomsLevel: string;
  topic: string;
}

const INITIAL_PYQ_DATA: PYQQuestion[] = [
  {
    id: "pyq-1",
    subjectCode: "BCS503",
    subjectName: "Theory of Computation",
    module: 1,
    marks: 8,
    questionText: "Define Deterministic Finite Automata (DFA). Construct a DFA to accept strings over {0, 1} ending with '01'. Give transition table and state diagram.",
    frequency: 4,
    yearsAppeared: ["Dec 2023", "July 2023", "Jan 2022", "July 2021"],
    bloomsLevel: "L3 Apply",
    topic: "Finite Automata",
  },
  {
    id: "pyq-2",
    subjectCode: "BCS503",
    subjectName: "Theory of Computation",
    module: 1,
    marks: 6,
    questionText: "Convert the following NFA with epsilon transitions into an equivalent DFA using subset construction method.",
    frequency: 3,
    yearsAppeared: ["July 2023", "Dec 2022", "Feb 2021"],
    bloomsLevel: "L3 Apply",
    topic: "NFA to DFA Conversion",
  },
  {
    id: "pyq-3",
    subjectCode: "BCS503",
    subjectName: "Theory of Computation",
    module: 2,
    marks: 8,
    questionText: "State and prove the Pumping Lemma for Regular Languages. Prove that L = {0^n 1^n | n >= 0} is not regular.",
    frequency: 5,
    yearsAppeared: ["Dec 2023", "July 2023", "Dec 2022", "Jan 2021", "Dec 2019"],
    bloomsLevel: "L4 Analyze",
    topic: "Pumping Lemma",
  },
  {
    id: "pyq-4",
    subjectCode: "BCS503",
    subjectName: "Theory of Computation",
    module: 3,
    marks: 10,
    questionText: "What is an ambiguous grammar? Check whether the grammar E -> E + E | E * E | id is ambiguous. Remove ambiguity using operator precedence rules.",
    frequency: 4,
    yearsAppeared: ["Dec 2023", "July 2022", "Jan 2022", "July 2020"],
    bloomsLevel: "L3 Apply",
    topic: "Context-Free Grammars",
  },
  {
    id: "pyq-5",
    subjectCode: "BCS502",
    subjectName: "Computer Networks",
    module: 1,
    marks: 8,
    questionText: "Explain the OSI Reference Model with a neat diagram and state the primary functions of each of the seven layers.",
    frequency: 5,
    yearsAppeared: ["Dec 2023", "July 2023", "Jan 2022", "Dec 2021", "July 2020"],
    bloomsLevel: "L2 Understand",
    topic: "OSI 7-Layer Architecture",
  },
  {
    id: "pyq-6",
    subjectCode: "BCS502",
    subjectName: "Computer Networks",
    module: 2,
    marks: 6,
    questionText: "Differentiate between TCP and UDP protocols with comparison table covering reliability, header size, error checking, and use cases.",
    frequency: 4,
    yearsAppeared: ["Dec 2023", "July 2022", "Jan 2022", "July 2021"],
    bloomsLevel: "L2 Understand",
    topic: "Transport Layer Protocols",
  },
  {
    id: "pyq-7",
    subjectCode: "BCS501",
    subjectName: "Software Engineering",
    module: 1,
    marks: 8,
    questionText: "Compare the Waterfall Model and Agile Scrum methodology. Under what project conditions should each be adopted?",
    frequency: 3,
    yearsAppeared: ["Dec 2023", "July 2023", "Jan 2022"],
    bloomsLevel: "L4 Analyze",
    topic: "SDLC Methodologies",
  },
  {
    id: "pyq-8",
    subjectCode: "BCS301",
    subjectName: "Mathematics for CSE",
    module: 2,
    marks: 8,
    questionText: "Find all eigenvalues and corresponding eigenvectors for the matrix A = [[3, 1, 4], [0, 2, 6], [0, 0, 5]]. Verify trace invariance.",
    frequency: 4,
    yearsAppeared: ["Dec 2023", "July 2023", "Jan 2022", "Dec 2021"],
    bloomsLevel: "L3 Apply",
    topic: "Eigenvalues & Diagonalization",
  },
];

const REVISION_SUMMARIES: Record<string, Array<{ module: number; title: string; formulas: string[]; keyPoints: string[] }>> = {
  BCS503: [
    {
      module: 1,
      title: "Module 1: Finite Automata & Regular Expressions",
      formulas: [
        "DFA 5-Tuple: M = (Q, \\Sigma, \\delta, q_0, F)",
        "\\delta: Q \\times \\Sigma \\to Q",
        "Subset construction size: |Q_{DFA}| \\le 2^{|Q_{NFA}|}",
      ],
      keyPoints: [
        "A DFA has exactly one deterministic transition per symbol for every state.",
        "NFA with epsilon transitions can jump states without consuming any input character.",
        "Dead state must be explicitly shown for trap transitions in full-mark VTU questions.",
      ],
    },
    {
      module: 2,
      title: "Module 2: Regular Properties & Pumping Lemma",
      formulas: [
        "\\forall w \\in L, |w| \\ge p \\implies w = xyz",
        "|y| > 0, \\quad |xy| \\le p",
        "\\forall i \\ge 0, \\quad x y^i z \\in L",
      ],
      keyPoints: [
        "Always pick a suitable string w with length at least p expressed in terms of p.",
        "Show pumping lemma violation by finding at least one power of i that takes string outside L.",
        "Homomorphism and inverse homomorphism preserve regularity.",
      ],
    },
    {
      module: 3,
      title: "Module 3: Context-Free Grammars & Pushdown Automata",
      formulas: [
        "CFG 4-Tuple: G = (V, T, P, S)",
        "PDA 7-Tuple: M = (Q, \\Sigma, \\Gamma, \\delta, q_0, Z_0, F)",
      ],
      keyPoints: [
        "A grammar is ambiguous if there exists a word w with two or more distinct leftmost derivation trees.",
        "PDAs use an auxiliary stack memory to match matching symbol counts such as a^n b^n.",
      ],
    },
  ],
  BCS502: [
    {
      module: 1,
      title: "Module 1: Computer Networks & Physical Layer",
      formulas: [
        "Nyquist Bit Rate = 2B \\log_2(V)",
        "Shannon Capacity C = B \\log_2(1 + SNR)",
      ],
      keyPoints: [
        "Physical layer transmits raw unstructured bit streams across physical mediums.",
        "Data Link layer provides node-to-node framing, flow control, and error correction (CRC).",
        "Network layer is responsible for logical IP addressing and host-to-host packet routing.",
      ],
    },
    {
      module: 2,
      title: "Module 2: Transport Layer (TCP / UDP)",
      formulas: [
        "Throughput = \\frac{\\text{Window Size} \\times MSS}{RTT}",
      ],
      keyPoints: [
        "TCP uses a 3-Way Handshake (SYN, SYN-ACK, ACK) for reliable connection setup.",
        "Sliding Window protocol prevents receiver buffer overflow.",
        "UDP is connectionless and low-overhead, ideal for real-time video and DNS.",
      ],
    },
  ],
};

export default function RushHoursPage() {
  const [activeTab, setActiveTab] = useState<"pyq" | "revision" | "test" | "upload">("pyq");
  const [selectedSubject, setSelectedSubject] = useState<string>("BCS503");
  const [selectedModule, setSelectedModule] = useState<number | "all">("all");
  const [selectedMarks, setSelectedMarks] = useState<number | "all">("all");
  const [questions, setQuestions] = useState<PYQQuestion[]>(INITIAL_PYQ_DATA);
  const [pinnedIds, setPinnedIds] = useState<Set<string>>(new Set());

  // Test Mode States
  const [testQuestion, setTestQuestion] = useState<PYQQuestion>(INITIAL_PYQ_DATA[0]);
  const [studentAnswerText, setStudentAnswerText] = useState<string>("");
  const [isGrading, setIsGrading] = useState<boolean>(false);
  const [rubricResult, setRubricResult] = useState<any | null>(null);

  // Upload Paper States
  const [isUploadingPaper, setIsUploadingPaper] = useState<boolean>(false);
  const [uploadNotice, setUploadNotice] = useState<string>("");

  const filteredQuestions = questions.filter((q) => {
    if (selectedSubject && q.subjectCode !== selectedSubject) return false;
    if (selectedModule !== "all" && q.module !== selectedModule) return false;
    if (selectedMarks !== "all" && q.marks !== selectedMarks) return false;
    return true;
  });

  const pinQuestionToNotebook = (q: PYQQuestion) => {
    try {
      const stored = localStorage.getItem("tuto_notebook_pages_v1");
      const currentPages = stored ? JSON.parse(stored) : [];
      const newPage = {
        id: `page-${Date.now()}`,
        title: `PYQ [${q.subjectCode} M${q.module} - ${q.marks}M]: ${q.topic}`,
        subject: q.subjectName,
        updatedAt: "Just now",
        content: `# VTU Examination Question (${q.marks} Marks)\n\n**Subject**: ${q.subjectCode} ${q.subjectName} | **Module**: ${q.module}\n**Appeared**: ${q.yearsAppeared.join(", ")} (${q.frequency}x)\n\n### Question:\n${q.questionText}\n\n## Solved Examination Answer Outline\n\n*Drafted from Rush Hours on ${new Date().toLocaleDateString()}*\n`,
      };
      localStorage.setItem("tuto_notebook_pages_v1", JSON.stringify([newPage, ...currentPages]));
      setPinnedIds((prev) => new Set(prev).add(q.id));
      setTimeout(() => {
        setPinnedIds((prev) => {
          const next = new Set(prev);
          next.delete(q.id);
          return next;
        });
      }, 3000);
    } catch (e) {
      console.error(e);
    }
  };

  const handleGradeWithRubric = async () => {
    if (!studentAnswerText.trim()) return;
    setIsGrading(true);
    setRubricResult(null);

    try {
      const res = await fetch("/api/rush-hours/grade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: testQuestion.questionText,
          studentAnswer: studentAnswerText,
          subject: `${testQuestion.subjectCode} ${testQuestion.subjectName}`,
          targetMarks: testQuestion.marks,
          moduleNumber: testQuestion.module,
        }),
      });

      if (!res.ok) throw new Error("Failed to evaluate answer.");
      const json = await res.json();
      setRubricResult(json.data || json);
    } catch (err: any) {
      alert("Error grading answer: " + err.message);
    } finally {
      setIsGrading(false);
    }
  };

  const handleUploadPaper = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploadingPaper(true);
    setUploadNotice(`Decomposing ${file.name} into VTU questions with Gemini…`);

    const formData = new FormData();
    formData.append("file", file);
    formData.append("subject", selectedSubject);

    try {
      const res = await fetch("/api/rush-hours/extract", {
        method: "POST",
        body: formData,
      });

      if (!res.ok) throw new Error("Failed to extract question paper.");
      const json = await res.json();
      const data = json.data || json;

      if (Array.isArray(data.questions) && data.questions.length > 0) {
        const newQs: PYQQuestion[] = data.questions.map((item: any, i: number) => ({
          id: `upload-${Date.now()}-${i}`,
          subjectCode: data.subjectCode || selectedSubject,
          subjectName: data.subjectName || "VTU Examination",
          module: item.module || 1,
          marks: item.marks || 8,
          questionText: item.questionText || item.text,
          frequency: item.frequencyCount || 1,
          yearsAppeared: item.yearsAppeared || [data.examSession || "Uploaded Session"],
          bloomsLevel: item.bloomsLevel || "L3 Apply",
          topic: item.questionNumber || "Past Paper Question",
        }));

        setQuestions((prev) => [...newQs, ...prev]);
        setUploadNotice(`Successfully imported ${newQs.length} questions from ${file.name}!`);
        setTimeout(() => setUploadNotice(""), 4500);
      } else {
        setUploadNotice("Paper parsed, but no structured questions found.");
        setTimeout(() => setUploadNotice(""), 4000);
      }
    } catch (err: any) {
      setUploadNotice("Error: " + err.message);
      setTimeout(() => setUploadNotice(""), 4000);
    } finally {
      setIsUploadingPaper(false);
    }
  };

  return (
    <RequireRole role="student">
      <PageHeader
        eyebrow="VTU 2022 Scheme Examination Prep"
        title="Rush *Hours.*"
        lead="High-frequency past university questions, last-minute module cheat sheets, and timed practice tests with automated AI rubric grading."
      />

      <div className="app-body" style={{ maxWidth: "1280px", margin: "0 auto" }}>
        {/* Navigation Tabs Bar */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "12px",
            borderBottom: "1px solid var(--rule, #cfccc7)",
            paddingBottom: "12px",
            marginBottom: "24px",
            flexWrap: "wrap",
          }}
        >
          {[
            { id: "pyq", label: "🔥 PYQ Question Bank & Frequency" },
            { id: "revision", label: "⚡ Exam Night Revision Sheets" },
            { id: "test", label: "✍️ Smart Practice Test & AI Grader" },
            { id: "upload", label: "📥 Upload Past Exam Paper" },
          ].map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as any)}
                style={{
                  padding: "8px 16px",
                  fontSize: "12px",
                  fontFamily: "var(--font-mono, monospace)",
                  fontWeight: isActive ? "bold" : "normal",
                  background: isActive ? "var(--ink, #14100f)" : "transparent",
                  color: isActive ? "#ffffff" : "var(--muted, #665d5a)",
                  border: isActive ? "1px solid var(--ink, #14100f)" : "1px solid var(--rule, #cfccc7)",
                  borderRadius: "2px",
                  cursor: "pointer",
                  transition: "all 0.15s ease",
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* TAB 1: PYQ Question Bank */}
        {activeTab === "pyq" && (
          <div>
            {/* Filter Row */}
            <div
              style={{
                display: "flex",
                gap: "16px",
                flexWrap: "wrap",
                alignItems: "center",
                padding: "16px",
                background: "var(--surface, #fcfcfb)",
                border: "1px solid var(--rule, #cfccc7)",
                borderRadius: "4px",
                marginBottom: "20px",
              }}
            >
              <div>
                <label style={{ display: "block", fontSize: "10px", fontFamily: "var(--font-mono, monospace)", color: "var(--muted, #665d5a)", marginBottom: "4px" }}>
                  SUBJECT
                </label>
                <select
                  value={selectedSubject}
                  onChange={(e) => setSelectedSubject(e.target.value)}
                  style={{
                    padding: "6px 12px",
                    fontSize: "12px",
                    fontFamily: "var(--font-mono, monospace)",
                    border: "1px solid var(--rule, #cfccc7)",
                    background: "#fff",
                  }}
                >
                  <option value="BCS503">BCS503: Theory of Computation</option>
                  <option value="BCS502">BCS502: Computer Networks</option>
                  <option value="BCS501">BCS501: Software Engineering</option>
                  <option value="BCS301">BCS301: Mathematics for CSE</option>
                </select>
              </div>

              <div>
                <label style={{ display: "block", fontSize: "10px", fontFamily: "var(--font-mono, monospace)", color: "var(--muted, #665d5a)", marginBottom: "4px" }}>
                  MODULE
                </label>
                <select
                  value={selectedModule}
                  onChange={(e) => setSelectedModule(e.target.value === "all" ? "all" : Number(e.target.value))}
                  style={{
                    padding: "6px 12px",
                    fontSize: "12px",
                    fontFamily: "var(--font-mono, monospace)",
                    border: "1px solid var(--rule, #cfccc7)",
                    background: "#fff",
                  }}
                >
                  <option value="all">All Modules (1–5)</option>
                  <option value={1}>Module 1</option>
                  <option value={2}>Module 2</option>
                  <option value={3}>Module 3</option>
                  <option value={4}>Module 4</option>
                  <option value={5}>Module 5</option>
                </select>
              </div>

              <div>
                <label style={{ display: "block", fontSize: "10px", fontFamily: "var(--font-mono, monospace)", color: "var(--muted, #665d5a)", marginBottom: "4px" }}>
                  MARKS SCHEME
                </label>
                <select
                  value={selectedMarks}
                  onChange={(e) => setSelectedMarks(e.target.value === "all" ? "all" : Number(e.target.value))}
                  style={{
                    padding: "6px 12px",
                    fontSize: "12px",
                    fontFamily: "var(--font-mono, monospace)",
                    border: "1px solid var(--rule, #cfccc7)",
                    background: "#fff",
                  }}
                >
                  <option value="all">All Marks Schemes</option>
                  <option value={2}>2 Marks</option>
                  <option value={5}>5 Marks</option>
                  <option value={6}>6 Marks</option>
                  <option value={8}>8 Marks</option>
                  <option value={10}>10 Marks</option>
                </select>
              </div>

              <div style={{ marginLeft: "auto", fontSize: "12px", fontFamily: "var(--font-mono, monospace)", color: "var(--muted, #665d5a)" }}>
                Showing <strong>{filteredQuestions.length}</strong> high-frequency examination questions
              </div>
            </div>

            {/* Questions Grid */}
            <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              {filteredQuestions.map((q) => {
                const isPinned = pinnedIds.has(q.id);
                return (
                  <div
                    key={q.id}
                    style={{
                      background: "#ffffff",
                      border: "1px solid var(--rule, #cfccc7)",
                      borderRadius: "4px",
                      padding: "20px 24px",
                      boxShadow: "0 2px 8px rgba(0,0,0,0.03)",
                      transition: "border-color 0.2s ease",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px", flexWrap: "wrap", gap: "8px" }}>
                      <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                        <span
                          style={{
                            background: "rgba(200, 16, 46, 0.08)",
                            color: "var(--red, #c8102e)",
                            fontFamily: "var(--font-mono, monospace)",
                            fontSize: "11px",
                            fontWeight: "bold",
                            padding: "3px 8px",
                            borderRadius: "2px",
                            border: "1px solid rgba(200, 16, 46, 0.2)",
                          }}
                        >
                          🔥 Appeared {q.frequency}x in VTU
                        </span>
                        <span style={{ fontSize: "11px", fontFamily: "var(--font-mono, monospace)", color: "var(--muted, #665d5a)" }}>
                          {q.subjectCode} • Module {q.module} • {q.marks} Marks
                        </span>
                        <span style={{ fontSize: "10px", fontFamily: "var(--font-mono, monospace)", background: "#f0f0ed", padding: "2px 6px", borderRadius: "2px" }}>
                          {q.bloomsLevel}
                        </span>
                      </div>

                      <div style={{ fontSize: "11px", fontFamily: "var(--font-mono, monospace)", color: "var(--muted, #665d5a)" }}>
                        Exams: {q.yearsAppeared.join(", ")}
                      </div>
                    </div>

                    <h3 style={{ fontSize: "15px", fontFamily: "var(--font-body, sans-serif)", fontWeight: 600, color: "var(--ink, #14100f)", lineHeight: 1.5, marginBottom: "16px" }}>
                      {q.questionText}
                    </h3>

                    <div style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
                      <Link
                        href={`/app/tutor?q=${encodeURIComponent(`For ${q.marks} marks in VTU ${q.subjectCode} Module ${q.module}: ${q.questionText}`)}&marks=${q.marks}&subject=${q.subjectCode}`}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "6px",
                          background: "var(--ink, #14100f)",
                          color: "#ffffff",
                          fontSize: "12px",
                          fontFamily: "var(--font-mono, monospace)",
                          padding: "6px 14px",
                          borderRadius: "2px",
                          textDecoration: "none",
                        }}
                      >
                        <span>Solve in AI Tutor ({q.marks}M Scheme)</span>
                        <ArrowRight size={12} />
                      </Link>

                      <button
                        type="button"
                        onClick={() => {
                          setTestQuestion(q);
                          setActiveTab("test");
                        }}
                        style={{
                          padding: "6px 14px",
                          fontSize: "12px",
                          fontFamily: "var(--font-mono, monospace)",
                          background: "transparent",
                          border: "1px solid var(--rule, #cfccc7)",
                          color: "var(--ink, #14100f)",
                          cursor: "pointer",
                          borderRadius: "2px",
                        }}
                      >
                        Take Practice Test
                      </button>

                      <button
                        type="button"
                        onClick={() => pinQuestionToNotebook(q)}
                        style={{
                          padding: "6px 12px",
                          fontSize: "11px",
                          fontFamily: "var(--font-mono, monospace)",
                          background: isPinned ? "#10b981" : "transparent",
                          color: isPinned ? "#ffffff" : "var(--muted, #665d5a)",
                          border: isPinned ? "1px solid #10b981" : "1px solid var(--rule, #cfccc7)",
                          cursor: "pointer",
                          borderRadius: "2px",
                          transition: "all 0.15s ease",
                        }}
                      >
                        {isPinned ? "✓ Pinned to Notebook" : "+ Pin to Notebook"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 2: Exam Night Revision */}
        {activeTab === "revision" && (
          <div>
            <div style={{ marginBottom: "20px" }}>
              <select
                value={selectedSubject}
                onChange={(e) => setSelectedSubject(e.target.value)}
                style={{
                  padding: "8px 14px",
                  fontSize: "13px",
                  fontFamily: "var(--font-mono, monospace)",
                  border: "1px solid var(--rule, #cfccc7)",
                  background: "#fff",
                }}
              >
                <option value="BCS503">BCS503: Theory of Computation</option>
                <option value="BCS502">BCS502: Computer Networks</option>
              </select>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))", gap: "20px" }}>
              {(REVISION_SUMMARIES[selectedSubject] || REVISION_SUMMARIES["BCS503"]).map((mod) => (
                <div
                  key={mod.module}
                  style={{
                    background: "#ffffff",
                    border: "1px solid var(--rule, #cfccc7)",
                    borderRadius: "4px",
                    padding: "20px",
                    boxShadow: "0 2px 8px rgba(0,0,0,0.03)",
                  }}
                >
                  <h3 style={{ fontSize: "14px", fontFamily: "var(--font-mono, monospace)", textTransform: "uppercase", color: "var(--red, #c8102e)", fontWeight: "bold", marginBottom: "12px" }}>
                    {mod.title}
                  </h3>

                  <div style={{ marginBottom: "16px" }}>
                    <div style={{ fontSize: "11px", fontFamily: "var(--font-mono, monospace)", color: "var(--muted, #665d5a)", textTransform: "uppercase", marginBottom: "6px" }}>
                      High-Yield Formulas & Mathematical Invariants:
                    </div>
                    {mod.formulas.map((f, i) => (
                      <div key={i} style={{ marginBottom: "8px" }}>
                        <MathBlock formula={f} />
                      </div>
                    ))}
                  </div>

                  <div>
                    <div style={{ fontSize: "11px", fontFamily: "var(--font-mono, monospace)", color: "var(--muted, #665d5a)", textTransform: "uppercase", marginBottom: "6px" }}>
                      Key Exam Takeaways:
                    </div>
                    <ul style={{ paddingLeft: "18px", margin: 0, fontSize: "12px", color: "var(--ink, #14100f)", lineHeight: 1.6 }}>
                      {mod.keyPoints.map((pt, i) => (
                        <li key={i}>{pt}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 3: Smart Practice Test & AI Grader */}
        {activeTab === "test" && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "24px" }}>
            {/* Left: Test Question & Writing Paper */}
            <div
              style={{
                background: "#ffffff",
                border: "1px solid var(--rule, #cfccc7)",
                borderRadius: "4px",
                padding: "24px",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
                <span style={{ fontSize: "11px", fontFamily: "var(--font-mono, monospace)", color: "var(--red, #c8102e)", fontWeight: "bold" }}>
                  VTU Timed Test • {testQuestion.marks} Marks
                </span>
                <span style={{ fontSize: "11px", fontFamily: "var(--font-mono, monospace)", color: "var(--muted, #665d5a)" }}>
                  {testQuestion.subjectCode} • Module {testQuestion.module}
                </span>
              </div>

              <h3 style={{ fontSize: "15px", fontFamily: "var(--font-body, sans-serif)", fontWeight: 600, color: "var(--ink, #14100f)", lineHeight: 1.5, marginBottom: "20px" }}>
                {testQuestion.questionText}
              </h3>

              <div style={{ marginBottom: "16px" }}>
                <label style={{ display: "block", fontSize: "11px", fontFamily: "var(--font-mono, monospace)", color: "var(--muted, #665d5a)", marginBottom: "6px" }}>
                  YOUR WRITTEN EXAMINATION ANSWER SHEET:
                </label>
                <textarea
                  rows={14}
                  value={studentAnswerText}
                  onChange={(e) => setStudentAnswerText(e.target.value)}
                  placeholder="Write your step-by-step examination answer here... Include definitions, formula statements, algorithm steps, and diagram labels."
                  style={{
                    width: "100%",
                    padding: "14px",
                    fontSize: "13px",
                    fontFamily: "var(--font-mono, monospace)",
                    border: "1px solid var(--rule, #cfccc7)",
                    borderRadius: "2px",
                    lineHeight: 1.6,
                    resize: "vertical",
                    boxSizing: "border-box",
                  }}
                />
              </div>

              <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
                <button
                  type="button"
                  onClick={handleGradeWithRubric}
                  disabled={isGrading || !studentAnswerText.trim()}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "8px",
                    background: "var(--red, #c8102e)",
                    color: "#ffffff",
                    fontSize: "12px",
                    fontFamily: "var(--font-mono, monospace)",
                    fontWeight: "bold",
                    padding: "10px 20px",
                    border: "none",
                    borderRadius: "2px",
                    cursor: isGrading ? "wait" : "pointer",
                  }}
                >
                  {isGrading ? "Grading with VTU Rubric…" : `Evaluate with VTU Rubric (${testQuestion.marks}M)`}
                </button>

                <button
                  type="button"
                  onClick={() => setStudentAnswerText(`Definition:\nA Deterministic Finite Automaton (DFA) is defined by a 5-tuple M = (Q, Sigma, delta, q0, F) where:\n- Q is a finite set of states\n- Sigma is an alphabet\n- delta: Q x Sigma -> Q is the transition function\n- q0 is the initial state\n- F is the set of final states.\n\nLanguage ending with '01':\nStates: q0 (start), q1 (saw 0), q2 (saw 01, final).\nTransition table:\nq0 on 0 -> q1, on 1 -> q0\nq1 on 0 -> q1, on 1 -> q2\nq2 on 0 -> q1, on 1 -> q0`)}
                  style={{
                    fontSize: "11px",
                    fontFamily: "var(--font-mono, monospace)",
                    background: "transparent",
                    border: "1px dashed var(--rule, #cfccc7)",
                    color: "var(--muted, #665d5a)",
                    padding: "8px 12px",
                    cursor: "pointer",
                  }}
                >
                  Load Sample Answer
                </button>
              </div>
            </div>

            {/* Right: AI Rubric Evaluation Scorecard */}
            <div
              style={{
                background: "var(--surface, #fcfcfb)",
                border: "1px solid var(--rule, #cfccc7)",
                borderRadius: "4px",
                padding: "24px",
              }}
            >
              <h3 style={{ fontSize: "13px", fontFamily: "var(--font-mono, monospace)", textTransform: "uppercase", color: "var(--ink, #14100f)", fontWeight: "bold", marginBottom: "16px" }}>
                VTU Evaluator Rubric Scorecard
              </h3>

              {isGrading && (
                <div style={{ padding: "40px 20px", textAlign: "center" }}>
                  <TutoLoader variant="voice" size="md" color="red" label="Evaluating intermediate steps, diagrams & formulas against VTU scheme…" />
                </div>
              )}

              {!isGrading && rubricResult && (
                <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                  {/* Score Banner */}
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "16px",
                      background: rubricResult.percentage >= 70 ? "#ecfdf5" : "#fffbeb",
                      border: `1px solid ${rubricResult.percentage >= 70 ? "#10b981" : "#f59e0b"}`,
                      borderRadius: "4px",
                    }}
                  >
                    <div>
                      <div style={{ fontSize: "11px", fontFamily: "var(--font-mono, monospace)", color: "var(--muted, #665d5a)" }}>
                        MARKS AWARDED
                      </div>
                      <div style={{ fontSize: "28px", fontWeight: "bold", fontFamily: "var(--font-mono, monospace)", color: "var(--ink, #14100f)" }}>
                        {rubricResult.marksAwarded} / {rubricResult.maxMarks}
                      </div>
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <span
                        style={{
                          fontSize: "18px",
                          fontWeight: "bold",
                          fontFamily: "var(--font-mono, monospace)",
                          padding: "4px 12px",
                          background: "#ffffff",
                          borderRadius: "4px",
                          border: "1px solid #dcd9d4",
                        }}
                      >
                        Grade: {rubricResult.grade || "A"}
                      </span>
                      <div style={{ fontSize: "11px", fontFamily: "var(--font-mono, monospace)", color: "var(--muted, #665d5a)", marginTop: "4px" }}>
                        Score: {rubricResult.percentage}%
                      </div>
                    </div>
                  </div>

                  <p style={{ fontSize: "13px", color: "var(--ink, #14100f)", lineHeight: 1.5, margin: 0 }}>
                    <strong>Evaluator Summary:</strong> {rubricResult.summary}
                  </p>

                  {/* Rubric Breakdown List */}
                  <div>
                    <div style={{ fontSize: "11px", fontFamily: "var(--font-mono, monospace)", color: "var(--muted, #665d5a)", textTransform: "uppercase", marginBottom: "8px" }}>
                      Criterion-by-Criterion Marks:
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                      {rubricResult.rubricBreakdown?.map((item: any, idx: number) => (
                        <div
                          key={idx}
                          style={{
                            padding: "10px 12px",
                            background: "#ffffff",
                            border: "1px solid var(--rule, #cfccc7)",
                            borderRadius: "2px",
                            fontSize: "12px",
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", fontWeight: "bold", fontFamily: "var(--font-mono, monospace)", marginBottom: "3px" }}>
                            <span>{item.criteria}</span>
                            <span style={{ color: "var(--red, #c8102e)" }}>
                              {item.score} / {item.maxScore}
                            </span>
                          </div>
                          <div style={{ color: "var(--muted, #665d5a)", fontSize: "11px" }}>{item.feedback}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Missing Points to achieve 10/10 */}
                  {rubricResult.missingPoints?.length > 0 && (
                    <div style={{ padding: "12px", background: "#fef2f2", border: "1px solid #fecaca", borderRadius: "2px" }}>
                      <div style={{ fontSize: "11px", fontFamily: "var(--font-mono, monospace)", fontWeight: "bold", color: "#991b1b", marginBottom: "6px" }}>
                        MISSING FOR FULL MARKS:
                      </div>
                      <ul style={{ margin: 0, paddingLeft: "16px", fontSize: "12px", color: "#7f1d1d" }}>
                        {rubricResult.missingPoints.map((pt: string, i: number) => (
                          <li key={i}>{pt}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {!isGrading && !rubricResult && (
                <div style={{ padding: "40px 20px", textAlign: "center", color: "var(--muted, #665d5a)", fontSize: "13px" }}>
                  Write your answer on the left and click <strong>&ldquo;Evaluate with VTU Rubric&rdquo;</strong> to receive instant grading and marks feedback from Gemini.
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: Upload Past Paper */}
        {activeTab === "upload" && (
          <div
            style={{
              maxWidth: "680px",
              margin: "0 auto",
              background: "#ffffff",
              border: "1px solid var(--rule, #cfccc7)",
              borderRadius: "4px",
              padding: "32px",
              textAlign: "center",
            }}
          >
            <h3 style={{ fontSize: "16px", fontFamily: "var(--font-body, sans-serif)", fontWeight: "bold", color: "var(--ink, #14100f)", marginBottom: "8px" }}>
              Upload VTU Previous Year Question Paper (PYQ)
            </h3>
            <p style={{ fontSize: "13px", color: "var(--muted, #665d5a)", marginBottom: "24px", lineHeight: 1.6 }}>
              Upload your college or university semester exam paper PDF or photo. Gemini AI will automatically extract each module&apos;s questions, marks, and frequency.
            </p>

            <div
              style={{
                border: "2px dashed var(--rule, #cfccc7)",
                borderRadius: "4px",
                padding: "36px 20px",
                background: "var(--surface, #fcfcfb)",
                marginBottom: "20px",
              }}
            >
              <input
                type="file"
                id="pyq-file-input"
                accept=".pdf,application/pdf,image/png,image/jpeg,.png,.jpg,.jpeg"
                onChange={handleUploadPaper}
                disabled={isUploadingPaper}
                style={{ display: "none" }}
              />
              <label
                htmlFor="pyq-file-input"
                style={{
                  display: "inline-block",
                  padding: "10px 24px",
                  background: "var(--ink, #14100f)",
                  color: "#ffffff",
                  fontSize: "12px",
                  fontFamily: "var(--font-mono, monospace)",
                  cursor: isUploadingPaper ? "wait" : "pointer",
                  borderRadius: "2px",
                  marginBottom: "8px",
                }}
              >
                {isUploadingPaper ? "Decomposing Paper…" : "Select Question Paper (PDF / Image)"}
              </label>
              <div style={{ fontSize: "11px", color: "var(--muted, #665d5a)", fontFamily: "var(--font-mono, monospace)" }}>
                Accepts VTU End-Semester Exam papers (PDF, PNG, JPG)
              </div>
            </div>

            {uploadNotice && (
              <div
                style={{
                  padding: "10px 14px",
                  background: "#f0fdf4",
                  border: "1px solid #bbf7d0",
                  color: "#166534",
                  fontSize: "12px",
                  fontFamily: "var(--font-mono, monospace)",
                  borderRadius: "2px",
                }}
              >
                {uploadNotice}
              </div>
            )}
          </div>
        )}
      </div>
    </RequireRole>
  );
}
