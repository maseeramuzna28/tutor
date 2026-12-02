"use client";

import React from "react";
import Link from "next/link";
import { Lightbulb, Calendar } from "lucide-react";
import { ArrowRight } from "@/components/Icons";
import { timeAgo } from "@/utils/format";

const STUDY_TIPS = [
  "Try solving previous year questions under timed mode. They reveal recurring VTU exam patterns.",
  "Use the Confusion Map right after class while concepts are fresh so gaps get fixed early.",
  "Break 8-mark answers into Definition, Labeled Diagram, and 5 crisp points with bold keywords.",
  "Save tricky derivations privately to My Notebook and review them 24 hours later for retention.",
  "Test yourself on Weakest Subjects first using RUSH HOURS Mock Tests.",
];

export default function UpcomingAndTip({
  upcomingEvents,
  error,
  onRetry,
}: {
  upcomingEvents: Array<{ id: string; kind: string; title: string; when: string; href: string }>;
  error?: any;
  onRetry?: () => void;
}) {
  const dayIndex = new Date().getDate() % STUDY_TIPS.length;
  const tip = STUDY_TIPS[dayIndex];

  return (
    <div style={{ display: "grid", gap: 18 }}>
      {/* Upcoming Events Timeline */}
      <section className="card" aria-labelledby="events-heading" style={{ borderRadius: 12, padding: 20 }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 14,
          }}
        >
          <h2 id="events-heading" className="card__title" style={{ margin: 0, fontSize: 19 }}>
            Upcoming Events
          </h2>
          <Link href="/app/notifications" className="btn-text" style={{ fontSize: 12 }}>
            View All <ArrowRight size={12} />
          </Link>
        </div>

        {error ? (
          <div>
            <p className="meta">Could not load events.</p>
            {onRetry && (
              <button type="button" className="btn btn--sm" onClick={onRetry}>
                Retry
              </button>
            )}
          </div>
        ) : upcomingEvents.length === 0 ? (
          <div style={{ padding: "14px 10px", border: "1px dashed var(--rule, #cfccc7)", borderRadius: 8, textAlign: "center" }}>
            <Calendar size={18} style={{ margin: "0 auto 6px", color: "var(--muted)" }} />
            <p className="meta" style={{ margin: 0 }}>
              No upcoming events. Add a study reminder below to schedule one.
            </p>
          </div>
        ) : (
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 12 }}>
            {upcomingEvents.map((ev) => (
              <li
                key={ev.id}
                style={{
                  display: "flex",
                  gap: 10,
                  alignItems: "flex-start",
                  paddingBottom: 10,
                  borderBottom: "1px solid var(--rule, #cfccc7)",
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: "50%",
                    background: "var(--red, #c8102e)",
                    marginTop: 6,
                    flexShrink: 0,
                  }}
                />
                <div style={{ minWidth: 0 }}>
                  <Link
                    href={ev.href}
                    style={{
                      fontWeight: 600,
                      fontSize: 14,
                      color: "var(--ink, #14100f)",
                      textDecoration: "none",
                      display: "block",
                    }}
                  >
                    {ev.title}
                  </Link>
                  <p className="meta" style={{ margin: "2px 0 0", fontSize: 12 }}>
                    {ev.kind} · {timeAgo(ev.when)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Small Study Tip Card (no quote-with-photo) */}
      <section
        className="card"
        aria-labelledby="tip-heading"
        style={{
          borderRadius: 12,
          padding: 18,
          background: "var(--paper-2, #e9e8e5)",
          borderLeft: "4px solid var(--red, #c8102e)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
          <Lightbulb size={16} color="var(--red, #c8102e)" aria-hidden="true" />
          <h2 id="tip-heading" className="card__label" style={{ margin: 0, color: "var(--ink, #14100f)" }}>
            Daily Study Tip
          </h2>
        </div>
        <p style={{ margin: 0, fontSize: 14, lineHeight: 1.55, color: "var(--ink-2, #3a3330)" }}>
          {tip}
        </p>
      </section>
    </div>
  );
}
