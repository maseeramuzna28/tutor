"use client";

import { useEffect } from "react";
import Link from "next/link";
import useAsync from "@/hooks/useAsync";
import { useRole } from "@/context/RoleContext";
import { notifications } from "@/services";
import PageHeader from "@/components/ui/PageHeader";
import { Loading, ErrorState, Empty } from "@/components/ui/States";
import RequireRole from "@/components/App/RequireRole";
import { timeAgo } from "@/utils/format";
import { createClient } from "@/lib/supabase/client";
import { ArrowRight } from "@/components/Icons";

function NotificationsContent() {
  const { role, authenticated } = useRole();
  const { data, loading, error, reload } = useAsync(
    () => notifications.list(role),
    [role]
  );

  // Real-time notification synchronization across sessions
  useEffect(() => {
    if (!authenticated) return;
    let supabase: any;
    try {
      supabase = createClient();
    } catch {
      return;
    }
    const channel = supabase
      .channel("notifications-live")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications" }, () => {
        reload();
        if (typeof window !== "undefined") {
          window.dispatchEvent(new Event("tuto:notifications-changed"));
        }
      })
      .subscribe();

    return () => {
      try {
        supabase.removeChannel(channel);
      } catch {}
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authenticated]);

  const items = data || [];

  return (
    <>
      <PageHeader
        eyebrow="Updates & Alerts"
        title="Notifications."
        lead="Community replies, faculty announcements, important questions, completed topics, mock test results, and due study reminders."
      />
      <div className="app-body" style={{ maxWidth: "52rem", margin: "0 auto" }}>
        {loading && <Loading label="Loading notifications..." />}
        {error && <ErrorState error={error} onRetry={reload} />}
        {!loading && items.length === 0 && (
          <Empty
            title="No notifications yet"
            text="Replies to your posts, faculty announcements, topic completions, and due reminders will appear here automatically."
          />
        )}

        {items.length > 0 && (
          <ul style={{ listStyle: "none", padding: 0, margin: 0, borderTop: "1px solid var(--rule, #cfccc7)" }}>
            {items.map((n: any) => (
              <li
                key={n.id}
                style={{
                  borderBottom: "1px solid var(--rule, #cfccc7)",
                }}
              >
                <Link
                  href={n.link || "/app/dashboard"}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 16,
                    padding: "14px 4px",
                    textDecoration: "none",
                    color: "inherit",
                  }}
                >
                  <div>
                    <p style={{ margin: "0 0 4px 0" }}>
                      <span className="tag" style={{ marginRight: 8 }}>
                        {(n.type || "update").replace(/_/g, " ")}
                      </span>
                      <strong style={{ fontSize: 14 }}>{n.title}</strong>
                    </p>
                    <p style={{ margin: "0 0 4px 0", fontSize: 14 }}>{n.message || n.text}</p>
                    <p className="meta" style={{ margin: 0 }}>{timeAgo(n.created_at || n.createdAt)}</p>
                  </div>
                  <ArrowRight size={16} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

export default function NotificationsPage() {
  return (
    <RequireRole role={["student", "faculty"]}>
      <NotificationsContent />
    </RequireRole>
  );
}
