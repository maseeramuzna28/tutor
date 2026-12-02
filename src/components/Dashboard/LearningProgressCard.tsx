"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "@/components/Icons";

interface SubjectProgressItem {
  code: string;
  name: string;
  fullName?: string;
  semester?: number;
  progress: number;
  testsTaken?: number;
  sessionsCount?: number;
}

export default function LearningProgressCard({
  overallProgress,
  subjects,
  hasAnyProgress,
  error,
  onRetry,
}: {
  overallProgress: number;
  subjects: SubjectProgressItem[];
  hasAnyProgress: boolean;
  error?: any;
  onRetry?: () => void;
}) {
  const [showModal, setShowModal] = useState(false);

  const clamped = Math.max(0, Math.min(100, Number(overallProgress) || 0));
  const radius = 46;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (clamped / 100) * circumference;

  if (error) {
    return (
      <section className="card" aria-labelledby="progress-heading">
        <h2 id="progress-heading" className="card__title" style={{ fontSize: 18 }}>
          Your Learning Progress
        </h2>
        <p className="meta">Could not load progress.</p>
        {onRetry && (
          <button type="button" className="btn btn--sm" onClick={onRetry}>
            Retry
          </button>
        )}
      </section>
    );
  }

  return (
    <section
      className="card"
      aria-labelledby="progress-heading"
      style={{ borderRadius: 12, padding: 22 }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 10,
          marginBottom: 16,
        }}
      >
        <div>
          <p className="card__label" style={{ marginBottom: 4 }}>
            Real-Time Syllabus Mastery
          </p>
          <h2 id="progress-heading" className="card__title" style={{ margin: 0, fontSize: 20 }}>
            Your Learning Progress
          </h2>
        </div>

        <button
          type="button"
          className="btn-text"
          onClick={() => setShowModal((v) => !v)}
          style={{ fontSize: 12 }}
        >
          View Details <ArrowRight size={12} />
        </button>
      </div>

      {!hasAnyProgress && subjects.every((s) => s.progress === 0) ? (
        <div className="state" style={{ padding: 24, borderRadius: 8 }}>
          <p className="state__title" style={{ fontSize: 18 }}>
            No progress yet
          </p>
          <p className="meta" style={{ margin: 0 }}>
            Start a lesson or attempt a mock test to see your real progress here.
          </p>
          <Link href="/app/tutor" className="btn btn--primary btn--sm" style={{ marginTop: 8 }}>
            Start Learning <ArrowRight size={14} />
          </Link>
        </div>
      ) : (
        <div className="dash-progress-grid">
          {/* Left: Lightweight SVG Progress Ring */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              padding: 12,
              background: "var(--paper, #f4f4f2)",
              borderRadius: 10,
              border: "1px solid var(--rule, #cfccc7)",
            }}
          >
            <svg width="116" height="116" viewBox="0 0 116 116" aria-label={`Overall progress ${clamped}%`}>
              <circle
                cx="58"
                cy="58"
                r={radius}
                fill="none"
                stroke="var(--rule, #cfccc7)"
                strokeWidth="10"
              />
              <circle
                cx="58"
                cy="58"
                r={radius}
                fill="none"
                stroke="var(--red, #c8102e)"
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                transform="rotate(-90 58 58)"
                style={{ transition: "stroke-dashoffset 0.8s var(--ease, ease)" }}
              />
              <text
                x="58"
                y="56"
                textAnchor="middle"
                fontFamily="var(--font-display), sans-serif"
                fontSize="24"
                fontWeight="700"
                fill="var(--ink, #14100f)"
              >
                {clamped}%
              </text>
              <text
                x="58"
                y="74"
                textAnchor="middle"
                fontFamily="var(--font-mono), monospace"
                fontSize="10"
                fill="var(--muted, #665d5a)"
              >
                OVERALL
              </text>
            </svg>
          </div>

          {/* Right: Horizontal Subject Bars (Lowest first) */}
          <div style={{ display: "grid", gap: 12, alignContent: "center" }}>
            {subjects.slice(0, 5).map((s) => (
              <div key={s.code}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: 13,
                    fontWeight: 600,
                    marginBottom: 4,
                  }}
                >
                  <span>
                    {s.code} · {s.name}
                  </span>
                  <span style={{ fontFamily: "var(--font-mono), monospace" }}>{s.progress}%</span>
                </div>
                <div className="bar" style={{ borderRadius: 4, overflow: "hidden" }}>
                  <span style={{ ["--w" as any]: s.progress }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {showModal && (
        <div
          role="region"
          aria-label="Detailed subject breakdown"
          style={{
            marginTop: 16,
            padding: 14,
            background: "var(--paper, #f4f4f2)",
            borderRadius: 8,
            border: "1px solid var(--rule, #cfccc7)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
            <strong style={{ fontSize: 13 }}>All Subjects Breakdown</strong>
            <Link href="/app/rush-hours" className="meta" style={{ textDecoration: "underline" }}>
              Practice Mock Tests
            </Link>
          </div>
          <div style={{ display: "grid", gap: 6 }}>
            {subjects.map((s) => (
              <div
                key={`det-${s.code}`}
                style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}
              >
                <span>
                  <strong>{s.code}</strong> ({s.fullName || s.name})
                </span>
                <span className="meta">
                  {s.progress}% · {s.testsTaken ?? 0} tests · {s.sessionsCount ?? 0} AI sessions
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
