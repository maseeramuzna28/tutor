"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useRole } from "@/context/RoleContext";
import { notifications } from "@/services";
import { DemoNote } from "../ui/States";
import { Menu, Close } from "../Icons";

interface NavItem {
  to: string;
  label: string;
  planned?: boolean;
}

const GROUPS: Record<"student" | "faculty" | "shared", NavItem[]> = {
  student: [
    { to: "/app/dashboard", label: "Dashboard" },
    { to: "/app/tutor", label: "AI Tutor" },
    { to: "/app/notebook", label: "My Notebook" },
    { to: "/app/rush-hours", label: "RUSH HOURS" },
    { to: "/app/community", label: "Community" },
    { to: "/app/confusion", label: "Confusion Map" },
    { to: "/app/lessons", label: "Concept Cluster & Lessons" },
    { to: "/app/rewards", label: "Leaderboard" },
  ],
  faculty: [
    { to: "/app/faculty", label: "Faculty Dashboard" },
    { to: "/app/confusion", label: "Confusion Map" },
    { to: "/app/rush-hours", label: "Important Questions & PYQs" },
    { to: "/app/curriculum", label: "Topics & Resources" },
    { to: "/app/community", label: "Community" },
    { to: "/app/outcomes", label: "Outcome Analytics" },
  ],
  shared: [
    { to: "/app/notifications", label: "Notifications" },
    { to: "/app/profile", label: "My Profile & Settings" },
  ],
};

export default function AppShell({ children }: { children: React.ReactNode }) {
  const { role, user, authenticated, logout } = useRole();
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!authenticated) {
      setUnread(0);
      return;
    }
    let alive = true;
    const load = () =>
      notifications
        .list(role)
        .then((list) => {
          if (alive && Array.isArray(list)) setUnread(list.length);
        })
        .catch(() => {});
    load();
    window.addEventListener("tuto:notifications-changed", load);
    return () => {
      alive = false;
      window.removeEventListener("tuto:notifications-changed", load);
    };
  }, [role, authenticated]);

  const handleSignOut = async () => {
    await logout();
    router.push("/login");
  };

  const sections = [
    {
      title: role === "faculty" ? "Faculty Workspace" : "Student Workspace",
      items: GROUPS[role],
    },
    { title: "Account", items: GROUPS.shared },
  ];

  const initials = (user?.display_name || "T")
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="app">
      {open && (
        <button
          type="button"
          className="scrim"
          aria-label="Close menu"
          onClick={() => setOpen(false)}
        />
      )}

      <aside className={`side${open ? " is-open" : ""}`} aria-label="App navigation">
        <Link href="/" className="wordmark" aria-label="TUTO home">
          TUTO<span className="wordmark__mark" aria-hidden="true" />
        </Link>
        {sections.map((g) => (
          <nav key={g.title} className="side__group" aria-label={g.title}>
            <h2>{g.title}</h2>
            <ul className="side__list">
              {g.items.map((item) => {
                const isActive = pathname === item.to;
                return (
                  <li key={item.to}>
                    <Link
                      href={item.to}
                      className={`side__link${isActive ? " active" : ""}`}
                      data-planned={item.planned ? "true" : "false"}
                    >
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        ))}
      </aside>

      <div className="app__main">
        <div className="topbar">
          <button
            type="button"
            className="topbar__menu"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
          >
            {open ? <Close /> : <Menu />}
          </button>
          <div className="topbar__right">
            <Link href="/app/notifications" className="notif-link">
              Notifications
              {unread > 0 && (
                <span className="count" aria-label={`${unread} notifications`}>
                  {unread}
                </span>
              )}
            </Link>

            {authenticated && user ? (
              <div style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
                <Link
                  href="/app/profile"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 8,
                    textDecoration: "none",
                    color: "inherit",
                    fontSize: 12,
                    fontWeight: 600,
                  }}
                >
                  <span
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: "50%",
                      background: "var(--ink, #14100f)",
                      color: "#fff",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 11,
                      fontFamily: "var(--font-mono, monospace)",
                    }}
                  >
                    {initials}
                  </span>
                  <span>{user.display_name}</span>
                  <span className="tag" style={{ textTransform: "uppercase" }}>
                    {user.role}
                  </span>
                </Link>
                <button
                  type="button"
                  className="btn-text"
                  onClick={handleSignOut}
                  style={{ fontSize: 12 }}
                >
                  Sign out
                </button>
              </div>
            ) : (
              <Link href="/login" className="btn btn--sm btn--primary">
                Sign in
              </Link>
            )}
          </div>
        </div>
        <DemoNote />
        <main id="main" key={pathname} className="page">
          {children}
        </main>
      </div>
    </div>
  );
}
