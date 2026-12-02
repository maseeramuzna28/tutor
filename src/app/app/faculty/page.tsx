"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import useAsync from "@/hooks/useAsync";
import { dashboard } from "@/services";
import { Loading, ErrorState } from "@/components/ui/States";
import { ArrowRight, Bell } from "@/components/Icons";
import RequireRole from "@/components/App/RequireRole";
import { timeAgo } from "@/utils/format";

function FacultyContent() {
  const { data, loading, error, reload } = useAsync(() => dashboard.faculty(), []);
  const [showSyllabus, setShowSyllabus] = useState(false);
  const syllabusRef = useRef<HTMLDivElement | null>(null);

  const toggleSyllabus = () => {
    const next = !showSyllabus;
    setShowSyllabus(next);
    if (next) {
      setTimeout(() => {
        syllabusRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }, 60);
    }
  };

  const user = data?.user;
  const firstName = (user?.display_name || "Professor").split(/\s+/)[0];
  const todayFormatted = new Intl.DateTimeFormat("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date());

  return (
    <div className="app-body" style={{ maxWidth: 1120, margin: "0 auto" }}>
      <header
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 16,
          paddingBottom: 20,
          marginBottom: 24,
          borderBottom: "1px solid var(--rule, #cfccc7)",
        }}
      >
        <div>
          <p className="meta" style={{ marginBottom: 2 }}>
            {todayFormatted} · Faculty Portal · {user?.college || "VTU"}
          </p>
          <h1 style={{ fontSize: 28, fontWeight: 700, margin: 0 }}>
            Welcome back, {firstName}.
          </h1>
        </div>

        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn btn--sm"
            aria-expanded={showSyllabus}
            onClick={toggleSyllabus}
          >
            {showSyllabus ? "Hide VTU Syllabus" : "View VTU Syllabus"}
          </button>
          <Link className="btn btn--primary btn--sm" href="/app/confusion">
            Smart Board Confusion Map <ArrowRight size={14} />
          </Link>
          <Link className="btn btn--sm" href="/app/rush-hours">
            Manage Important Questions
          </Link>
          <Link className="btn btn--sm" href="/app/curriculum">
            Announcements
          </Link>
          <Link
            href="/app/notifications"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "7px 10px",
              border: "1px solid var(--rule, #cfccc7)",
              borderRadius: 4,
              textDecoration: "none",
              color: "inherit",
              fontSize: 13,
            }}
          >
            <Bell size={15} />
            <span>{data?.unreadCount ?? 0}</span>
          </Link>
        </div>
      </header>

      {loading && <Loading label="Loading faculty analytics..." />}
      {error && <ErrorState error={error} onRetry={reload} />}

      {showSyllabus && data && (
        <section
          ref={syllabusRef}
          aria-label="VTU 2022 Scheme Syllabus"
          className="card"
          style={{
            marginBottom: 24,
            borderLeft: "4px solid var(--red, #c8102e)",
            borderRadius: 12,
            animation: "modal-in 0.35s var(--ease, ease) both",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
            <div>
              <p className="card__label" style={{ marginBottom: 2 }}>Pop-down Syllabus Reference</p>
              <h2 className="card__title" style={{ margin: 0, fontSize: 19 }}>
                VTU 2022 Scheme Syllabus ({(data.subjects || []).length} Subjects)
              </h2>
            </div>
            <Link href="/app/curriculum" className="btn-text" style={{ fontSize: 12 }}>
              Upload Syllabus PDF <ArrowRight size={12} />
            </Link>
          </div>
          <div className="grid grid--2" style={{ gap: 12 }}>
            {(data.subjects || []).map((s: any) => (
              <div
                key={`syl-${s.code}`}
                style={{
                  padding: "10px 14px",
                  border: "1px solid var(--rule, #cfccc7)",
                  borderRadius: 8,
                  background: "var(--paper, #f4f4f2)",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                  <strong>{s.code}</strong>
                  <span className="tag">Sem {s.semester}</span>
                </div>
                <p style={{ margin: 0, fontSize: 13 }}>{s.name}</p>
                <p className="meta" style={{ margin: "4px 0 0", fontSize: 12 }}>
                  Modules 1–5 · VTU 2022 Scheme
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {data && (
        <div className="split-main">
          {/* Left: Topic-wise Confusion & Completion */}
          <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
            <section>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 12 }}>
                <h2 style={{ fontSize: 17, fontWeight: 700, margin: 0 }}>
                  Topic-Wise Classroom Confusion
                </h2>
                <Link href="/app/confusion" className="btn-text" style={{ fontSize: 12 }}>
                  Update Completed Topics <ArrowRight size={12} />
                </Link>
              </div>

              {(data.topicStats || []).length === 0 ? (
                <p className="meta">
                  No completed topics tracked yet. Open Confusion Map to mark a taught topic as completed and collect live student understanding votes.
                </p>
              ) : (
                <div style={{ borderTop: "1px solid var(--rule, #cfccc7)" }}>
                  {data.topicStats.slice(0, 8).map((t: any) => (
                    <div
                      key={t.id}
                      style={{
                        padding: "10px 4px",
                        borderBottom: "1px solid var(--rule, #cfccc7)",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                        <span style={{ fontWeight: 600, fontSize: 14 }}>
                          <span className="tag" style={{ marginRight: 8 }}>{t.subject_code} M{t.module_number}</span>
                          {t.topic_name}
                        </span>
                        <span className="meta">
                          {t.totalVotes} responses · {t.understoodPct}% understood · {t.confusionPct}% need explanation
                        </span>
                      </div>
                      <div className="bar" aria-hidden="true">
                        <span style={{ ["--w" as any]: t.confusionPct || 0 }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 12 }}>
                <h2 style={{ fontSize: 17, fontWeight: 700, margin: 0 }}>
                  Published Important Questions (RUSH HOURS)
                </h2>
                <Link href="/app/rush-hours" className="btn-text" style={{ fontSize: 12 }}>
                  Publish Question <ArrowRight size={12} />
                </Link>
              </div>

              {(data.importantQuestions || []).length === 0 ? (
                <p className="meta">No faculty important questions published yet.</p>
              ) : (
                <ul style={{ listStyle: "none", padding: 0, margin: 0, borderTop: "1px solid var(--rule, #cfccc7)" }}>
                  {data.importantQuestions.map((q: any) => (
                    <li
                      key={q.id}
                      style={{
                        padding: "9px 4px",
                        borderBottom: "1px solid var(--rule, #cfccc7)",
                        fontSize: 13,
                      }}
                    >
                      <span className="tag" style={{ marginRight: 8 }}>{q.subject_code} M{q.module_number}</span>
                      <span>{q.question_text}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          {/* Right: Subjects, Announcements & Notifications */}
          <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
            <section>
              <h2 style={{ fontSize: 17, fontWeight: 700, margin: "0 0 12px 0" }}>
                VTU 2022 Scheme Subjects
              </h2>
              <ul style={{ listStyle: "none", padding: 0, margin: 0, borderTop: "1px solid var(--rule, #cfccc7)" }}>
                {(data.subjects || []).map((s: any) => (
                  <li
                    key={s.code}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      padding: "8px 4px",
                      borderBottom: "1px solid var(--rule, #cfccc7)",
                      fontSize: 13,
                    }}
                  >
                    <span>
                      <strong>{s.code}</strong> · {s.name}
                    </span>
                    <span className="meta">Sem {s.semester}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 10 }}>
                <h2 style={{ fontSize: 17, fontWeight: 700, margin: 0 }}>Recent Announcements</h2>
                <Link href="/app/curriculum" className="btn-text" style={{ fontSize: 12 }}>
                  Publish <ArrowRight size={12} />
                </Link>
              </div>
              {(data.announcements || []).length === 0 ? (
                <p className="meta">No announcements published yet.</p>
              ) : (
                <ul style={{ listStyle: "none", padding: 0, margin: 0, borderTop: "1px solid var(--rule, #cfccc7)" }}>
                  {data.announcements.map((a: any) => (
                    <li key={a.id} style={{ padding: "8px 4px", borderBottom: "1px solid var(--rule, #cfccc7)", fontSize: 13 }}>
                      <strong>{a.title}</strong>
                      <p className="meta" style={{ marginTop: 2 }}>{timeAgo(a.created_at)}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}

export default function FacultyDashboardPage() {
  return (
    <RequireRole role="faculty">
      <FacultyContent />
    </RequireRole>
  );
}
