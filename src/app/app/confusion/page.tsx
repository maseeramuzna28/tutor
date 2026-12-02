"use client";

import { useEffect, useState } from "react";
import PageHeader from "@/components/ui/PageHeader";
import { Loading, ErrorState, Empty } from "@/components/ui/States";
import RequireRole from "@/components/App/RequireRole";
import { useRole } from "@/context/RoleContext";
import { createClient } from "@/lib/supabase/client";

const SUBJECT_LIST = [
  { code: "BMATS101", name: "Engineering Mathematics M1", semester: 1 },
  { code: "BMATS201", name: "Engineering Mathematics M2", semester: 2 },
  { code: "BCS301", name: "Engineering Mathematics M3", semester: 3 },
  { code: "BCS304", name: "Data Structures & Algorithms", semester: 3 },
  { code: "BMATS401", name: "Engineering Mathematics M4", semester: 4 },
  { code: "BCS405A", name: "Discrete Mathematical Structures", semester: 4 },
  { code: "BCS502", name: "Computer Networks", semester: 5 },
  { code: "BCS503", name: "Theory of Computation", semester: 5 },
];

function ConfusionMapContent() {
  const { role } = useRole();
  const isFaculty = role === "faculty";

  const [subject, setSubject] = useState("BCS503");
  const [semester, setSemester] = useState("all");
  const [moduleNum, setModuleNum] = useState("all");
  const [topics, setTopics] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [smartBoardMode, setSmartBoardMode] = useState(false);

  // Faculty Mark Topic Completed form
  const [newSubj, setNewSubj] = useState("BCS503");
  const [newSem, setNewSem] = useState("5");
  const [newMod, setNewMod] = useState("1");
  const [newTopicName, setNewTopicName] = useState("");
  const [submittingTopic, setSubmittingTopic] = useState(false);
  const [votingId, setVotingId] = useState<string | null>(null);

  const loadTopics = async () => {
    try {
      const qs = new URLSearchParams();
      if (subject) qs.set("subject", subject);
      if (semester !== "all") qs.set("semester", semester);
      if (moduleNum !== "all") qs.set("module", moduleNum);

      const res = await fetch(`/api/confusion?${qs.toString()}`, { credentials: "include" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load confusion map.");
      setTopics(json.data || json || []);
      setError("");
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTopics();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subject, semester, moduleNum]);

  // Supabase Realtime synchronization between Faculty Smart Board and Students
  useEffect(() => {
    let supabase: any;
    try {
      supabase = createClient();
    } catch {
      return;
    }
    const channel = supabase
      .channel("confusion-live-sync")
      .on("postgres_changes", { event: "*", schema: "public", table: "confusion_topics" }, () => {
        loadTopics();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "confusion_votes" }, () => {
        loadTopics();
      })
      .subscribe();

    return () => {
      try {
        supabase.removeChannel(channel);
      } catch {}
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subject, semester, moduleNum]);

  const handleMarkTopicCompleted = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newTopicName.trim().length < 2) return;
    setSubmittingTopic(true);
    setError("");
    try {
      const res = await fetch("/api/confusion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          subject_code: newSubj,
          semester: Number(newSem) || 5,
          module_number: Number(newMod) || 1,
          topic_name: newTopicName.trim(),
          is_completed: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to mark topic completed.");
      setNewTopicName("");
      setSubject(newSubj);
      await loadTopics();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmittingTopic(false);
    }
  };

  const submitVote = async (topicId: string, vote: "understood" | "need_explanation") => {
    setVotingId(topicId);
    try {
      const res = await fetch("/api/confusion/vote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ topic_id: topicId, vote }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Vote failed.");
      const stats = json.data || json;
      setTopics((prev) =>
        prev.map((t) =>
          t.id === topicId
            ? {
                ...t,
                myVote: stats.myVote,
                totalResponses: stats.totalResponses,
                understoodCount: stats.understoodCount,
                needExplanationCount: stats.needExplanationCount,
                understoodPct: stats.understoodPct,
                confusionPct: stats.confusionPct,
              }
            : t
        )
      );
    } catch (err: any) {
      setError(err.message);
    } finally {
      setVotingId(null);
    }
  };

  const completedTopics = topics.filter((t) => t.is_completed);
  const myUnderstoodCount = completedTopics.filter((t) => t.myVote === "understood").length;
  const myNeedsHelpCount = completedTopics.filter((t) => t.myVote === "need_explanation").length;

  return (
    <>
      <PageHeader
        eyebrow={isFaculty ? "Faculty Smart Board" : "Classroom Understanding Sync"}
        title="Confusion *Map.*"
        lead={
          isFaculty
            ? "Mark taught topics as completed and monitor real-time classroom understanding across your lecture hall."
            : "Vote on topics your professor has taught so faculty see where the class needs another explanation."
        }
      >
        {isFaculty && (
          <button
            type="button"
            className={smartBoardMode ? "btn btn--primary btn--sm" : "btn btn--sm"}
            onClick={() => setSmartBoardMode((s) => !s)}
          >
            {smartBoardMode ? "Exit Smart Board View" : "Classroom Smart Board View"}
          </button>
        )}
      </PageHeader>

      <div
        className="app-body"
        style={{
          maxWidth: smartBoardMode ? 1400 : 1120,
          margin: "0 auto",
        }}
      >
        {/* Filter Row */}
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 20 }}>
          <select value={subject} onChange={(e) => setSubject(e.target.value)} style={{ padding: "8px 10px", border: "1px solid var(--rule)" }}>
            <option value="">All Subjects</option>
            {SUBJECT_LIST.map((s) => (
              <option key={s.code} value={s.code}>
                {s.code} · {s.name}
              </option>
            ))}
          </select>
          <select value={semester} onChange={(e) => setSemester(e.target.value)} style={{ padding: "8px 10px", border: "1px solid var(--rule)" }}>
            <option value="all">All Semesters</option>
            {[1, 2, 3, 4, 5].map((s) => (
              <option key={s} value={String(s)}>Semester {s}</option>
            ))}
          </select>
          <select value={moduleNum} onChange={(e) => setModuleNum(e.target.value)} style={{ padding: "8px 10px", border: "1px solid var(--rule)" }}>
            <option value="all">All Modules</option>
            {[1, 2, 3, 4, 5].map((m) => (
              <option key={m} value={String(m)}>Module {m}</option>
            ))}
          </select>
        </div>

        {/* Faculty Control: Select Subject/Module/Topic & Mark as Completed */}
        {isFaculty && !smartBoardMode && (
          <form
            onSubmit={handleMarkTopicCompleted}
            style={{
              marginBottom: 28,
              padding: 18,
              background: "var(--surface, #fcfcfb)",
              border: "1px solid var(--rule, #cfccc7)",
            }}
          >
            <h2 style={{ fontSize: 16, fontWeight: 700, margin: "0 0 12px 0" }}>
              Mark Taught Topic as Completed (Notifies Students Live)
            </h2>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10 }}>
              <select value={newSubj} onChange={(e) => setNewSubj(e.target.value)} style={{ padding: "8px 10px", border: "1px solid var(--rule)" }}>
                {SUBJECT_LIST.map((s) => (
                  <option key={s.code} value={s.code}>{s.code} · {s.name}</option>
                ))}
              </select>
              <select value={newSem} onChange={(e) => setNewSem(e.target.value)} style={{ padding: "8px 10px", border: "1px solid var(--rule)" }}>
                {[1, 2, 3, 4, 5].map((s) => <option key={s} value={String(s)}>Sem {s}</option>)}
              </select>
              <select value={newMod} onChange={(e) => setNewMod(e.target.value)} style={{ padding: "8px 10px", border: "1px solid var(--rule)" }}>
                {[1, 2, 3, 4, 5].map((m) => <option key={m} value={String(m)}>Module {m}</option>)}
              </select>
              <input
                type="text"
                value={newTopicName}
                onChange={(e) => setNewTopicName(e.target.value)}
                placeholder="Topic (e.g. Deterministic Finite Automata)"
                style={{ padding: "8px 10px", border: "1px solid var(--rule)" }}
              />
            </div>
            <button
              type="submit"
              className="btn btn--primary btn--sm"
              style={{ marginTop: 12 }}
              disabled={submittingTopic || newTopicName.trim().length < 2}
            >
              {submittingTopic ? "Publishing…" : "Mark Topic as Completed"}
            </button>
          </form>
        )}

        {/* Student Personal Understanding History Summary */}
        {!isFaculty && completedTopics.length > 0 && (
          <div style={{ marginBottom: 20, fontSize: 13 }}>
            <strong>Your Understanding Progress:</strong> {myUnderstoodCount} understood · {myNeedsHelpCount} need more explanation ·{" "}
            {completedTopics.length - myUnderstoodCount - myNeedsHelpCount} pending your feedback
          </div>
        )}

        {error && <ErrorState error={{ message: error }} onRetry={loadTopics} />}
        {loading && <Loading label="Syncing live classroom map..." />}

        {!loading && completedTopics.length === 0 && (
          <Empty
            title="No completed topics yet for this filter"
            text={
              isFaculty
                ? "Select a subject, module, and topic above and click 'Mark Topic as Completed' to collect instant classroom understanding."
                : "Your faculty has not marked topics completed for this filter yet."
            }
          />
        )}

        {/* Topics Grid / Smart Board View */}
        {completedTopics.length > 0 && (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: smartBoardMode ? "repeat(auto-fit, minmax(min(100%, 340px), 1fr))" : "1fr",
              gap: smartBoardMode ? 24 : 0,
              borderTop: smartBoardMode ? "none" : "1px solid var(--rule, #cfccc7)",
            }}
          >
            {completedTopics.map((t) => (
              <div
                key={t.id}
                style={{
                  padding: smartBoardMode ? 24 : "16px 4px",
                  border: smartBoardMode ? "2px solid var(--ink, #14100f)" : "none",
                  borderBottom: smartBoardMode ? "2px solid var(--ink, #14100f)" : "1px solid var(--rule, #cfccc7)",
                  background: smartBoardMode ? "#fff" : "transparent",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, flexWrap: "wrap" }}>
                  <div>
                    <p className="meta" style={{ marginBottom: 4 }}>
                      <span className="tag" style={{ marginRight: 8 }}>
                        {t.subject_code} · Sem {t.semester} · Module {t.module_number}
                      </span>
                      Completed
                    </p>
                    <h3 style={{ margin: 0, fontSize: smartBoardMode ? 22 : 17, fontWeight: 700 }}>
                      {t.topic_name}
                    </h3>
                  </div>

                  {/* Student Vote Controls */}
                  {!isFaculty && (
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <button
                        type="button"
                        disabled={votingId === t.id}
                        className={t.myVote === "understood" ? "btn btn--primary btn--sm" : "btn btn--sm"}
                        onClick={() => submitVote(t.id, "understood")}
                      >
                        I Understood
                      </button>
                      <button
                        type="button"
                        disabled={votingId === t.id}
                        className={t.myVote === "need_explanation" ? "btn btn--primary btn--sm" : "btn btn--sm"}
                        onClick={() => submitVote(t.id, "need_explanation")}
                      >
                        I Need More Explanation
                      </button>
                    </div>
                  )}
                </div>

                {/* Live Aggregate Stats (Faculty Smart Board + Aggregate Ratio) */}
                {(isFaculty || t.totalResponses > 0) && (
                  <div style={{ marginTop: 14 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: smartBoardMode ? 15 : 13, marginBottom: 6 }}>
                      <span style={{ color: "#065f46", fontWeight: 700 }}>
                        Understood: {t.understoodPct}% ({t.understoodCount})
                      </span>
                      <span style={{ color: "#991b1b", fontWeight: 700 }}>
                        Need more explanation: {t.confusionPct}% ({t.needExplanationCount})
                      </span>
                      <span className="meta">Total responded: {t.totalResponses}</span>
                    </div>

                    <div style={{ height: smartBoardMode ? 14 : 8, background: "#fee2e2", borderRadius: 4, overflow: "hidden" }}>
                      <div
                        style={{
                          width: `${t.understoodPct}%`,
                          height: "100%",
                          background: "#10b981",
                          transition: "width 0.3s ease",
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

export default function ConfusionPage() {
  return (
    <RequireRole role={["student", "faculty"]}>
      <ConfusionMapContent />
    </RequireRole>
  );
}
