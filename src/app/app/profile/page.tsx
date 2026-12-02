"use client";

import { useState } from "react";
import useAsync from "@/hooks/useAsync";
import { useRole } from "@/context/RoleContext";
import { profile } from "@/services";
import PageHeader from "@/components/ui/PageHeader";
import { Loading, ErrorState } from "@/components/ui/States";
import RequireRole from "@/components/App/RequireRole";

function ProfileForm({ initial, onSaved }: { initial: any; onSaved: () => void }) {
  const [v, setV] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState(false);
  const [fail, setFail] = useState("");

  const set = (k: string) => (e: any) =>
    setV((s: any) => ({ ...s, [k]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const er: Record<string, string> = {};
    if ((v.name || "").trim().length < 2) er.name = "Enter your full name.";
    if ((v.bio || "").length > 280) er.bio = "Keep your bio under 280 characters.";
    setErrors(er);
    setOk(false);
    if (Object.keys(er).length) return;
    setBusy(true);
    setFail("");
    try {
      await profile.update(v.role, v);
      setOk(true);
      onSaved();
    } catch (err: any) {
      setFail(err.message);
    } finally {
      setBusy(false);
    }
  };

  const initials = (v.name || "T")
    .split(/\s+/)
    .map((s: string) => s[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <form className="form" onSubmit={submit} noValidate style={{ maxWidth: "46rem" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 16 }}>
        {v.avatar_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={v.avatar_url}
            alt={v.name}
            style={{ width: 64, height: 64, borderRadius: "50%", objectFit: "cover", border: "1px solid var(--rule)" }}
          />
        ) : (
          <div
            style={{
              width: 64,
              height: 64,
              borderRadius: "50%",
              background: "var(--ink, #14100f)",
              color: "#fff",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontFamily: "var(--font-mono, monospace)",
              fontWeight: 700,
              fontSize: 20,
            }}
          >
            {initials}
          </div>
        )}
        <div>
          <p style={{ margin: 0, fontWeight: 700, fontSize: 16 }}>{v.name}</p>
          <p className="meta" style={{ margin: "2px 0" }}>
            Public Anonymous Community ID: <strong>{v.anonymous_alias || "Assigned"}</strong>
          </p>
          <p className="meta" style={{ margin: 0 }}>
            Your USN, email, and personal profile are strictly private to you.
          </p>
        </div>
      </div>

      <div className="form-grid-2">
        <div className="field" data-invalid={errors.name ? "true" : "false"}>
          <label htmlFor="pf-name">Full Name</label>
          <input id="pf-name" value={v.name} onChange={set("name")} />
          {errors.name && <span className="field__error">{errors.name}</span>}
        </div>
        <div className="field">
          <label htmlFor="pf-username">Username</label>
          <input id="pf-username" value={v.username || ""} onChange={set("username")} />
        </div>
      </div>

      <div className="form-grid-2">
        {v.role === "student" && (
          <div className="field">
            <label htmlFor="pf-usn">USN (Private)</label>
            <input id="pf-usn" value={v.usn || ""} onChange={set("usn")} placeholder="1VT22CS045" />
          </div>
        )}
        <div className="field">
          <label htmlFor="pf-college">College</label>
          <input id="pf-college" value={v.college || ""} onChange={set("college")} />
        </div>
      </div>

      <div className="form-grid-2">
        <div className="field">
          <label htmlFor="pf-branch">Branch</label>
          <select id="pf-branch" value={v.branch || "CSE"} onChange={set("branch")}>
            <option value="CSE">CSE</option>
            <option value="CSE-AIML">CSE (AI &amp; ML)</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="pf-sem">Semester</label>
          <select id="pf-sem" value={String(v.semester || 5)} onChange={set("semester")}>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
              <option key={s} value={String(s)}>
                Semester {s}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="field">
        <label htmlFor="pf-avatar">Profile Picture URL (optional)</label>
        <input id="pf-avatar" type="url" value={v.avatar_url || ""} onChange={set("avatar_url")} placeholder="https://..." />
      </div>

      <div className="field" data-invalid={errors.bio ? "true" : "false"}>
        <label htmlFor="pf-bio">Short Bio</label>
        <textarea id="pf-bio" value={v.bio || ""} onChange={set("bio")} />
        <span className="field__hint">{(v.bio || "").length} / 280 characters</span>
        {errors.bio && <span className="field__error">{errors.bio}</span>}
      </div>

      {ok && <p className="notice notice--ok" role="status">Profile updated in Supabase.</p>}
      {fail && <p className="notice notice--error" role="alert">{fail}</p>}

      <button className="btn btn--primary" type="submit" disabled={busy}>
        {busy ? "Saving…" : "Save Profile"}
      </button>
    </form>
  );
}

function ProfileContent() {
  const { role, refreshAuth } = useRole();
  const { data, loading, error, reload } = useAsync(() => profile.get(role), [role]);

  return (
    <>
      <PageHeader
        eyebrow="Private Account & Settings"
        title="My *Profile.*"
        lead="Your private details stay strictly hidden from Community and public rankings."
      />
      <div className="app-body">
        {loading && <Loading label="Loading profile..." />}
        {error && <ErrorState error={error} onRetry={reload} />}
        {data && <ProfileForm key={data.id + role} initial={data} onSaved={() => { reload(); refreshAuth(); }} />}
      </div>
    </>
  );
}

export default function ProfilePage() {
  return (
    <RequireRole role={["student", "faculty"]}>
      <ProfileContent />
    </RequireRole>
  );
}
