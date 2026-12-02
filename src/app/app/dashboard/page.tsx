"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  Flame,
  Search,
  Sparkles,
  Trophy,
} from "lucide-react";
import useAsync from "@/hooks/useAsync";
import { dashboard } from "@/services";
import { ArrowRight, Bell } from "@/components/Icons";
import RequireRole from "@/components/App/RequireRole";
import DashboardLogoReveal from "@/components/Dashboard/DashboardLogoReveal";

const LearningProgressCard = dynamic(
  () => import("@/components/Dashboard/LearningProgressCard"),
  {
    ssr: false,
    loading: () => (
      <div className="card" style={{ borderRadius: 12, minHeight: 220 }}>
        <div className="state__bar" />
      </div>
    ),
  }
);

const UpcomingAndTip = dynamic(() => import("@/components/Dashboard/UpcomingAndTip"), {
  ssr: false,
  loading: () => (
    <div className="card" style={{ borderRadius: 12, minHeight: 220 }}>
      <div className="state__bar" />
    </div>
  ),
});

const DashboardTasksSection = dynamic(
  () => import("@/components/Dashboard/DashboardTasksSection"),
  {
    ssr: false,
    loading: () => (
      <div className="card" style={{ borderRadius: 12, minHeight: 160 }}>
        <div className="state__bar" />
      </div>
    ),
  }
);

const DAILY_TAGLINES = [
  "Keep going. Your hard work builds a brighter future.",
  "Small daily steps turn tough VTU modules into strengths.",
  "Clarity comes from testing what you know — ask and practice.",
  "Focus on one concept at a time and build unstoppable momentum.",
];

function getTimeOfDayGreeting(): string {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return "Good Morning";
  if (hour >= 12 && hour < 17) return "Good Afternoon";
  if (hour >= 17 && hour < 21) return "Good Evening";
  return "Good Night";
}

function StudentDashboardContent() {
  const router = useRouter();
  const { data, loading, error, reload, setData } = useAsync(() => dashboard.student(), []);
  const [searchText, setSearchText] = useState("");

  const user = data?.user;
  const firstName = useMemo(() => {
    const raw = (user?.display_name || "").trim();
    return raw ? raw.split(/\s+/)[0] : "there";
  }, [user?.display_name]);

  const initials = useMemo(() => {
    return (user?.display_name || "T")
      .split(/\s+/)
      .map((s: string) => s[0])
      .join("")
      .slice(0, 2)
      .toUpperCase();
  }, [user?.display_name]);

  const greeting = getTimeOfDayGreeting();
  const tagline = DAILY_TAGLINES[new Date().getDate() % DAILY_TAGLINES.length];

  const recentActivity = data?.recentTutorActivity || [];
  const lastActivity = recentActivity[0];
  const continueHref = lastActivity
    ? lastActivity.isConversation
      ? `/app/tutor?conv=${lastActivity.id}`
      : `/app/tutor?q=${encodeURIComponent(lastActivity.title || "")}`
    : "/app/tutor";

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchText.trim();
    if (!q) {
      router.push("/app/tutor");
      return;
    }
    router.push(`/app/tutor?q=${encodeURIComponent(q)}`);
  };

  const addTask = async (title: string, subjectCode: string) => {
    const res = await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, subject_code: subjectCode || null }),
    });
    if (res.ok) {
      const json = await res.json();
      const created = json.data || json;
      setData((prev: any) => (prev ? { ...prev, tasks: [created, ...(prev.tasks || [])] } : prev));
    }
  };

  const toggleTask = async (task: any) => {
    const nextDone = !task.completed;
    setData((prev: any) =>
      prev
        ? {
            ...prev,
            tasks: prev.tasks.map((t: any) => (t.id === task.id ? { ...t, completed: nextDone } : t)),
          }
        : prev
    );
    await fetch(`/api/tasks/${task.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ completed: nextDone }),
    });
  };

  const saveEditTask = async (id: string, title: string) => {
    const res = await fetch(`/api/tasks/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    });
    if (res.ok) {
      const json = await res.json();
      const updated = json.data || json;
      setData((prev: any) =>
        prev ? { ...prev, tasks: prev.tasks.map((t: any) => (t.id === id ? updated : t)) } : prev
      );
    }
  };

  const deleteTask = async (id: string) => {
    setData((prev: any) =>
      prev ? { ...prev, tasks: prev.tasks.filter((t: any) => t.id !== id) } : prev
    );
    await fetch(`/api/tasks/${id}`, { method: "DELETE" });
  };

  const addReminder = async (title: string, remindAt: string) => {
    const res = await fetch("/api/reminders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, remind_at: new Date(remindAt).toISOString() }),
    });
    if (res.ok) {
      reload();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("tuto:notifications-changed"));
      }
    }
  };

  const deleteReminder = async (id: string) => {
    setData((prev: any) =>
      prev ? { ...prev, reminders: prev.reminders.filter((r: any) => r.id !== id) } : prev
    );
    await fetch(`/api/reminders/${id}`, { method: "DELETE" });
  };

  return (
    <div className="app-body">
      <DashboardLogoReveal />

      <div className="dash-wrap">
        {/* 1. TOP BAR */}
        <header
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 16,
            paddingBottom: 14,
            borderBottom: "1px solid var(--rule, #cfccc7)",
          }}
        >
          <div>
            <h1
              style={{
                fontFamily: "var(--font-display), sans-serif",
                fontSize: "clamp(1.6rem, 2.6vw, 2.2rem)",
                fontWeight: 700,
                margin: 0,
                lineHeight: 1.15,
                color: "var(--ink, #14100f)",
              }}
            >
              {greeting}, {firstName}!
            </h1>
            <p className="meta" style={{ margin: "4px 0 0" }}>
              {tagline}
            </p>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <form
              onSubmit={handleSearch}
              role="search"
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "6px 12px",
                background: "var(--surface, #fcfcfb)",
                border: "1px solid var(--rule, #cfccc7)",
                borderRadius: 999,
                flex: "1 1 200px",
                maxWidth: "100%",
              }}
            >
              <Search size={15} color="var(--muted)" aria-hidden="true" />
              <input
                type="search"
                aria-label="Search topics or subjects"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Search topics, subjects..."
                style={{
                  border: 0,
                  background: "transparent",
                  outline: "none",
                  fontSize: 13,
                  width: "100%",
                  color: "var(--ink)",
                }}
              />
            </form>

            <Link
              href="/app/notifications"
              aria-label={`Notifications (${data?.unreadCount ?? 0} unread)`}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "8px 12px",
                borderRadius: 999,
                border: "1px solid var(--rule, #cfccc7)",
                background: "var(--surface, #fcfcfb)",
                color: "var(--ink)",
                textDecoration: "none",
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              <Bell size={15} aria-hidden="true" />
              <span>{data?.unreadCount ?? 0}</span>
            </Link>

            <Link
              href="/app/profile"
              aria-label="Open My Profile"
              style={{
                width: 38,
                height: 38,
                borderRadius: "50%",
                background: "var(--ink, #14100f)",
                color: "#fff",
                display: "grid",
                placeItems: "center",
                textDecoration: "none",
                fontFamily: "var(--font-mono), monospace",
                fontWeight: 700,
                fontSize: 13,
                overflow: "hidden",
              }}
            >
              {user?.avatar_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={user.avatar_url}
                  alt={user.display_name || "Profile"}
                  style={{ width: "100%", height: "100%", objectFit: "cover" }}
                />
              ) : (
                initials
              )}
            </Link>
          </div>
        </header>

        {/* 2. WELCOME HERO CARD + 3. STAT CARDS (2x2) */}
        <section className="dash-hero-row" aria-label="Overview">
          {/* Welcome Hero Card */}
          <div
            style={{
              background: "linear-gradient(135deg, var(--night, #120d0d) 0%, #241717 100%)",
              color: "var(--on-night, #f2eeec)",
              borderRadius: 14,
              padding: "26px 28px",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 20,
              position: "relative",
              overflow: "hidden",
            }}
          >
            <div style={{ maxWidth: 440, zIndex: 1 }}>
              <p
                style={{
                  fontFamily: "var(--font-mono), monospace",
                  fontSize: 11,
                  letterSpacing: "0.1em",
                  textTransform: "uppercase",
                  color: "var(--red-on-night, #ff5c6c)",
                  margin: "0 0 8px",
                }}
              >
                {user?.branch ? `${user.branch} · Semester ${user.semester || 5}` : "Your Study Workspace"}
              </p>
              <h2
                style={{
                  fontFamily: "var(--font-display), sans-serif",
                  fontSize: "clamp(1.6rem, 2.5vw, 2.25rem)",
                  lineHeight: 1.1,
                  margin: "0 0 10px",
                  color: "#fff",
                }}
              >
                Welcome back, {firstName}
              </h2>
              <p style={{ margin: "0 0 18px", fontSize: 14, color: "var(--on-night-muted, #a89f9b)", lineHeight: 1.5 }}>
                {lastActivity
                  ? `Pick up where you left off: "${lastActivity.title.slice(0, 68)}"`
                  : "Pick up where you left off or start a new VTU RAG or General AI session."}
              </p>
              <Link href={continueHref} className="btn btn--primary btn--sm">
                {lastActivity ? "Continue Learning" : "Start Learning"} <ArrowRight size={14} />
              </Link>
            </div>

            {/* Lightweight Decorative SVG */}
            <svg
              aria-hidden="true"
              className="dash-hero-svg"
              width="120"
              height="120"
              viewBox="0 0 120 120"
              style={{ flexShrink: 0, opacity: 0.22 }}
            >
              <circle cx="60" cy="60" r="48" fill="none" stroke="#ff5c6c" strokeWidth="2" strokeDasharray="6 6" />
              <circle cx="60" cy="60" r="30" fill="none" stroke="#f2eeec" strokeWidth="1.5" />
              <path d="M44 60 L56 72 L78 48" fill="none" stroke="#ff5c6c" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>

          {/* 2x2 Stat Cards */}
          <div className="dash-stat-grid">
            {loading ? (
              Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="card" style={{ borderRadius: 12, padding: 18 }}>
                  <div className="state__bar" />
                </div>
              ))
            ) : error ? (
              <div className="card" style={{ gridColumn: "1 / -1", borderRadius: 12 }}>
                <p className="meta">Could not load stats.</p>
                <button type="button" className="btn btn--sm" onClick={reload}>
                  Retry
                </button>
              </div>
            ) : (
              <>
                <div className="card" style={{ borderRadius: 12, padding: 18 }}>
                  <BookOpen size={18} color="var(--ink)" aria-hidden="true" />
                  <div className="big-number" style={{ fontSize: "2.1rem", marginTop: 10 }}>
                    {data?.subjectsCount ?? 0}
                  </div>
                  <p className="meta" style={{ margin: "4px 0 0" }}>
                    Subjects
                  </p>
                </div>

                <div className="card" style={{ borderRadius: 12, padding: 18 }}>
                  <Sparkles size={18} color="var(--red)" aria-hidden="true" />
                  <div className="big-number" style={{ fontSize: "2.1rem", marginTop: 10 }}>
                    {data?.overallProgress ?? 0}%
                  </div>
                  <p className="meta" style={{ margin: "4px 0 0" }}>
                    Overall Progress
                  </p>
                </div>

                <div className="card" style={{ borderRadius: 12, padding: 18 }}>
                  <Flame size={18} color="var(--red)" aria-hidden="true" />
                  <div className="big-number" style={{ fontSize: "2.1rem", marginTop: 10 }}>
                    {data?.studyStreakDays ?? 0}d
                  </div>
                  <p className="meta" style={{ margin: "4px 0 0" }}>
                    Study Streak
                  </p>
                </div>

                <div className="card" style={{ borderRadius: 12, padding: 18 }}>
                  <Trophy size={18} color="var(--ink)" aria-hidden="true" />
                  <div className="big-number" style={{ fontSize: "2.1rem", marginTop: 10 }}>
                    {data?.myRank ? `#${data.myRank}` : "—"}
                  </div>
                  <p className="meta" style={{ margin: "4px 0 0" }}>
                    Rank
                  </p>
                </div>
              </>
            )}
          </div>
        </section>

        {/* 4. YOUR LEARNING PROGRESS + 5. UPCOMING EVENTS & 6. STUDY TIP */}
        <div className="dash-bottom-grid">
          <LearningProgressCard
            overallProgress={data?.overallProgress ?? 0}
            subjects={data?.subjectProgress || []}
            hasAnyProgress={Boolean(data?.hasAnyProgress)}
            error={error}
            onRetry={reload}
          />

          <UpcomingAndTip
            upcomingEvents={data?.upcomingEvents || []}
            error={error}
            onRetry={reload}
          />
        </div>

        {/* Preserved Study To-Do & Reminders */}
        {data && (
          <DashboardTasksSection
            tasks={data.tasks || []}
            reminders={data.reminders || []}
            onAddTask={addTask}
            onToggleTask={toggleTask}
            onSaveEditTask={saveEditTask}
            onDeleteTask={deleteTask}
            onAddReminder={addReminder}
            onDeleteReminder={deleteReminder}
          />
        )}
      </div>
    </div>
  );
}

export default function StudentDashboardPage() {
  return (
    <RequireRole role="student">
      <StudentDashboardContent />
    </RequireRole>
  );
}
