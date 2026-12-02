"use client";

import { useState } from "react";
import useAsync from "@/hooks/useAsync";
import { rewards } from "@/services";
import PageHeader from "@/components/ui/PageHeader";
import { Loading, ErrorState, Empty } from "@/components/ui/States";
import RequireRole from "@/components/App/RequireRole";
import { timeAgo } from "@/utils/format";

function LeaderboardContent() {
  const [scope, setScope] = useState<"all" | "college" | "class">("all");
  const summary = useAsync(() => rewards.summary(), []);
  const board = useAsync(() => rewards.leaderboard(scope as any, "all"), [scope]);

  const rows = board.data || [];
  const top3 = rows.slice(0, 3);
  const myEntry = rows.find((r: any) => r.you);
  const points = summary.data?.points ?? 0;
  const level = Math.floor(points / 100) + 1;
  const levelProgress = points % 100;
  const topPoints = rows[0]?.points || 1;

  return (
    <>
      <PageHeader
        eyebrow="Live Academic Standings"
        title="Points & *Leaderboard.*"
        lead="Real-time student rankings updated automatically from verified MCQ mock tests, community replies, and faculty-verified contributions."
      />

      <div className="app-body" style={{ maxWidth: 1080, margin: "0 auto" }}>
        {/* Current User Rank & Progress Summary */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 20,
            padding: "16px 20px",
            background: "var(--surface, #fcfcfb)",
            border: "1px solid var(--rule, #cfccc7)",
            marginBottom: 24,
          }}
        >
          <div>
            <p className="meta" style={{ margin: 0 }}>Your Current Standing</p>
            <h2 style={{ margin: "4px 0 0 0", fontSize: 22 }}>
              {myEntry ? `Rank #${myEntry.rank}` : "Unranked"} · {points} pts
            </h2>
          </div>
          <div style={{ minWidth: 240, flex: "0 1 320px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 6 }}>
              <span>Level {level}</span>
              <span className="meta">{100 - levelProgress} pts to Level {level + 1}</span>
            </div>
            <div className="bar" aria-hidden="true">
              <span style={{ ["--w" as any]: levelProgress }} />
            </div>
          </div>
        </div>

        {/* Scope Selector & Top 3 Podium */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: 18 }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>Rankings</h2>
          <div className="seg" role="group" aria-label="Leaderboard scope">
            <button type="button" aria-pressed={scope === "all"} onClick={() => setScope("all")}>
              All Students
            </button>
            <button type="button" aria-pressed={scope === "college"} onClick={() => setScope("college")}>
              My College
            </button>
            <button type="button" aria-pressed={scope === "class"} onClick={() => setScope("class")}>
              My Branch &amp; Sem
            </button>
          </div>
        </div>

        {board.loading && <Loading label="Loading live rankings..." />}
        {board.error && <ErrorState error={board.error} onRetry={board.reload} />}

        {!board.loading && rows.length === 0 && (
          <Empty title="No student scores yet" text="Complete an MCQ mock test or answer community doubts to claim #1." />
        )}

        {top3.length > 0 && (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
              gap: 16,
              marginBottom: 24,
            }}
          >
            {top3.map((r: any) => (
              <div
                key={r.rank}
                style={{
                  padding: "16px 18px",
                  border: r.you ? "2px solid var(--signal, #c8102e)" : "1px solid var(--rule, #cfccc7)",
                  background: "#fff",
                }}
              >
                <p className="meta" style={{ fontWeight: 700, color: r.rank === 1 ? "var(--signal, #c8102e)" : undefined }}>
                  #{r.rank} Position
                </p>
                <h3 style={{ margin: "4px 0", fontSize: 17 }}>{r.name}</h3>
                <p className="meta" style={{ margin: "0 0 8px 0" }}>
                  {r.branch || "CSE"} Sem {r.semester || 5} · {r.college}
                </p>
                <p style={{ margin: 0, fontFamily: "var(--font-mono, monospace)", fontWeight: 700, fontSize: 18 }}>
                  {r.points} pts
                </p>
              </div>
            ))}
          </div>
        )}

        {/* Full Live Table */}
        {rows.length > 0 && (
          <div className="table-wrap" style={{ marginBottom: 32 }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Student</th>
                  <th>Branch / Sem</th>
                  <th>Points</th>
                  <th>Progress</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r: any) => (
                  <tr key={r.rank + r.alias} style={{ fontWeight: r.you ? 700 : 400 }}>
                    <td>#{r.rank}</td>
                    <td>{r.name}</td>
                    <td className="meta">{r.branch || "CSE"} · Sem {r.semester || 5}</td>
                    <td style={{ fontFamily: "var(--font-mono, monospace)" }}>{r.points} pts</td>
                    <td style={{ minWidth: 120 }}>
                      <div className="bar" aria-hidden="true">
                        <span style={{ ["--w" as any]: Math.round((r.points / topPoints) * 100) }} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Points Transaction History */}
        {summary.data?.transactions && summary.data.transactions.length > 0 && (
          <section>
            <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 10 }}>Recent Points Transactions</h2>
            <ul style={{ listStyle: "none", padding: 0, margin: 0, borderTop: "1px solid var(--rule, #cfccc7)" }}>
              {summary.data.transactions.map((t: any) => (
                <li
                  key={t.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    padding: "9px 4px",
                    borderBottom: "1px solid var(--rule, #cfccc7)",
                    fontSize: 13,
                  }}
                >
                  <span>{t.action.replace(/[:_]/g, " ")}</span>
                  <span className="meta">
                    <strong style={{ color: "#065f46", marginRight: 10 }}>+{t.points} pts</strong>
                    {timeAgo(t.created_at)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </>
  );
}

export default function RewardsPage() {
  return (
    <RequireRole role="student">
      <LeaderboardContent />
    </RequireRole>
  );
}
