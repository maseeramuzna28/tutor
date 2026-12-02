"use client";

import { useState } from "react";
import useAsync from "@/hooks/useAsync";
import { community } from "@/services";
import PageHeader from "@/components/ui/PageHeader";
import { Loading, ErrorState, Empty } from "@/components/ui/States";
import { timeAgo } from "@/utils/format";
import RequireRole from "@/components/App/RequireRole";
import { useRole } from "@/context/RoleContext";

const STUDENT_TAGS = ["Question", "Discussion", "Resource"];
const FACULTY_TAGS = ["Announcement", "Resource", "Discussion", "Question"];

function PostItem({
  post,
  isFaculty,
  onUpvote,
  onReply,
  onReport,
  onRemove,
}: {
  post: any;
  isFaculty: boolean;
  onUpvote: (id: string) => Promise<void>;
  onReply: (id: string, text: string) => Promise<void>;
  onReport: (targetType: "post" | "reply", id: string) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [reported, setReported] = useState(false);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (text.trim().length < 2) {
      setErr("Write a reply first.");
      return;
    }
    setBusy(true);
    setErr("");
    try {
      await onReply(post.id, text.trim());
      setText("");
    } catch (error: any) {
      setErr(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <article
      style={{
        padding: "18px 4px",
        borderBottom: "1px solid var(--rule, #cfccc7)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 8 }}>
        <span className="tag">{post.tag}</span>
        {post.subject_code && <span className="tag">{post.subject_code}</span>}
        <strong style={{ fontSize: 13 }}>{post.author}</strong>
        <span className="meta">
          {post.authorRole === "faculty" ? "Verified Anonymous Faculty" : "Anonymous Student"} · {timeAgo(post.createdAt)}
        </span>
      </div>

      {post.title && (
        <h3 style={{ margin: "0 0 6px 0", fontSize: 16, fontWeight: 700 }}>{post.title}</h3>
      )}

      <p style={{ margin: "0 0 12px 0", fontSize: 15, lineHeight: 1.65 }}>{post.body}</p>

      <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
        <button
          type="button"
          className="btn-text"
          aria-pressed={post.upvoted}
          onClick={() => onUpvote(post.id)}
        >
          {post.upvoted ? "Upvoted" : "Helpful"} ({post.upvotes || 0})
        </button>

        <button
          type="button"
          className="btn-text"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          Replies ({(post.replies || []).length})
        </button>

        <button
          type="button"
          className="btn-text"
          disabled={reported}
          onClick={async () => {
            await onReport("post", post.id);
            setReported(true);
          }}
        >
          {reported ? "Reported" : "Report"}
        </button>

        {isFaculty && (
          <button
            type="button"
            className="btn-text"
            style={{ color: "var(--signal, #c8102e)" }}
            onClick={() => onRemove(post.id)}
          >
            Moderate / Remove
          </button>
        )}
      </div>

      {open && (
        <div style={{ marginTop: 14, paddingLeft: 16, borderLeft: "2px solid var(--rule, #cfccc7)" }}>
          {(post.replies || []).map((r: any) => (
            <div key={r.id} style={{ padding: "8px 0", borderBottom: "1px solid var(--rule, #cfccc7)" }}>
              <p style={{ margin: 0, fontSize: 13 }}>
                <strong>{r.author}</strong>{" "}
                <span className="meta">
                  {r.authorRole === "faculty" ? "Anonymous Faculty" : "Anonymous Student"} · {timeAgo(r.createdAt)}
                </span>
              </p>
              <p style={{ margin: "4px 0 0 0", fontSize: 14, lineHeight: 1.5 }}>{r.body}</p>
            </div>
          ))}

          <form onSubmit={send} style={{ marginTop: 12, display: "flex", gap: 8, flexWrap: "wrap" }}>
            <input
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Write an anonymous helpful reply..."
              style={{
                flex: 1,
                minWidth: 200,
                padding: "8px 12px",
                border: "1px solid var(--rule, #cfccc7)",
                borderRadius: 4,
                fontSize: 13,
              }}
            />
            <button type="submit" className="btn btn--sm btn--primary" disabled={busy}>
              {busy ? "Sending…" : "Reply"}
            </button>
          </form>
          {err && <p className="field__error" style={{ marginTop: 6 }}>{err}</p>}
        </div>
      )}
    </article>
  );
}

function CommunityContent() {
  const { role } = useRole();
  const isFaculty = role === "faculty";
  const { data, loading, error, reload, setData } = useAsync(() => community.list(), []);

  const [filter, setFilter] = useState("All");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [tag, setTag] = useState(isFaculty ? "Announcement" : "Question");
  const [subjectCode, setSubjectCode] = useState("");
  const [posting, setPosting] = useState(false);
  const [formError, setFormError] = useState("");
  const [sent, setSent] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (body.trim().length < 8) {
      setFormError("Write at least 8 characters.");
      return;
    }
    setPosting(true);
    setFormError("");
    setSent(false);
    try {
      const p = await community.create({
        title: title.trim() || undefined,
        body: body.trim(),
        tag,
        subject_code: subjectCode || undefined,
        is_announcement: isFaculty && tag === "Announcement",
      });
      setData((prev: any) => [p, ...(prev || [])]);
      setTitle("");
      setBody("");
      setSent(true);
    } catch (err: any) {
      setFormError(err.message);
    } finally {
      setPosting(false);
    }
  };

  const upvote = async (id: string) => {
    try {
      const res = await community.upvote(id);
      setData((prev: any) =>
        (prev || []).map((p: any) =>
          p.id === id ? { ...p, upvotes: res.upvotes, upvoted: res.upvoted } : p
        )
      );
    } catch (err: any) {
      setFormError(err.message);
    }
  };

  const reply = async (id: string, text: string) => {
    const r = await community.reply(id, text);
    setData((prev: any) =>
      (prev || []).map((p: any) =>
        p.id === id ? { ...p, replies: [...(p.replies || []), r] } : p
      )
    );
  };

  const report = async (targetType: "post" | "reply", targetId: string) => {
    await community.report(targetType, targetId);
    reload();
  };

  const remove = async (id: string) => {
    await community.remove(id);
    setData((prev: any) => (prev || []).filter((p: any) => p.id !== id));
  };

  const tagOptions = isFaculty ? FACULTY_TAGS : STUDENT_TAGS;
  const posts = (data || []).filter((p: any) => filter === "All" || p.tag === filter);

  return (
    <>
      <PageHeader
        eyebrow="Anonymous Academic Community"
        title="Ask without *hesitation.*"
        lead="All student and faculty identities are masked automatically behind consistent anonymous IDs — zero names, USNs, or emails exposed."
      />

      <div className="app-body" style={{ maxWidth: 1080, margin: "0 auto" }}>
        <div className="split-main">
          <div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
              {["All", "Question", "Discussion", "Resource", "Announcement"].map((t) => (
                <button
                  key={t}
                  type="button"
                  className={filter === t ? "btn btn--sm btn--primary" : "btn btn--sm"}
                  onClick={() => setFilter(t)}
                >
                  {t}
                </button>
              ))}
            </div>

            {loading && <Loading label="Loading anonymous feed..." />}
            {error && <ErrorState error={error} onRetry={reload} />}
            {!loading && posts.length === 0 && (
              <Empty title="No posts yet" text="Start the first anonymous academic discussion on the right." />
            )}

            <div style={{ borderTop: "1px solid var(--rule, #cfccc7)" }}>
              {posts.map((p: any) => (
                <PostItem
                  key={p.id}
                  post={p}
                  isFaculty={isFaculty}
                  onUpvote={upvote}
                  onReply={reply}
                  onReport={report}
                  onRemove={remove}
                />
              ))}
            </div>
          </div>

          <aside>
            <h2 style={{ fontSize: 18, fontWeight: 700, margin: "0 0 12px 0" }}>
              {isFaculty ? "Post Anonymously as Faculty" : "Ask Anonymously as Student"}
            </h2>
            <p className="meta" style={{ marginBottom: 14 }}>
              Your real name, email, and USN are never attached to public API responses or UI state.
            </p>

            <form className="form" onSubmit={submit}>
              <div className="field">
                <label htmlFor="comm-title">Topic / Title (optional)</label>
                <input
                  id="comm-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Short headline..."
                />
              </div>

              <div className="form-grid-2" style={{ gap: 10 }}>
                <div className="field">
                  <label htmlFor="comm-tag">Category</label>
                  <select id="comm-tag" value={tag} onChange={(e) => setTag(e.target.value)}>
                    {tagOptions.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="comm-subj">Subject</label>
                  <select id="comm-subj" value={subjectCode} onChange={(e) => setSubjectCode(e.target.value)}>
                    <option value="">General</option>
                    <option value="BMATS101">M1</option>
                    <option value="BMATS201">M2</option>
                    <option value="BCS301">M3</option>
                    <option value="BMATS401">M4</option>
                    <option value="BCS304">DSA</option>
                    <option value="BCS405A">DMS</option>
                    <option value="BCS502">CN</option>
                    <option value="BCS503">TOC</option>
                  </select>
                </div>
              </div>

              <div className="field" data-invalid={formError ? "true" : "false"}>
                <label htmlFor="comm-body">Message</label>
                <textarea
                  id="comm-body"
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Share your doubt, explanation, or resource..."
                />
                {formError && <span className="field__error">{formError}</span>}
              </div>

              {sent && <p className="notice notice--ok">Posted anonymously to the community feed.</p>}

              <button type="submit" className="btn btn--primary" disabled={posting}>
                {posting ? "Posting…" : `Publish as Anonymous ${isFaculty ? "Faculty" : "Student"}`}
              </button>
            </form>
          </aside>
        </div>
      </div>
    </>
  );
}

export default function CommunityPage() {
  return (
    <RequireRole role={["student", "faculty"]}>
      <CommunityContent />
    </RequireRole>
  );
}
