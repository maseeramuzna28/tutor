"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { auth } from "@/services";
import { useRole } from "@/context/RoleContext";
import GridBackground from "@/components/ui/GridBackground";
import RevealText from "@/components/ui/RevealText";
import { ArrowRight } from "@/components/Icons";

const COPY = {
  login: {
    eyebrow: "Portal Sign In",
    title: "Welcome *back.*",
    cta: "Sign in",
    altText: "New to TUTO?",
    altTo: "/signup",
    altLabel: "Create an account",
  },
  signup: {
    eyebrow: "Create Account",
    title: "Start with your *account.*",
    cta: "Create account",
    altText: "Already have an account?",
    altTo: "/login",
    altLabel: "Sign in",
  },
};

function Field({
  id,
  label,
  type = "text",
  autoComplete,
  placeholder,
  value,
  onChange,
  error,
  children,
}: {
  id: string;
  label: string;
  type?: string;
  autoComplete?: string;
  placeholder?: string;
  value?: string;
  onChange?: (e: any) => void;
  error?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="field" data-invalid={error ? "true" : "false"}>
      <label htmlFor={id}>{label}</label>
      {children || (
        <input
          id={id}
          type={type}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          autoComplete={autoComplete}
          aria-invalid={error ? "true" : "false"}
          aria-describedby={error ? `${id}-err` : undefined}
        />
      )}
      {error && (
        <span className="field__error" id={`${id}-err`}>
          {error}
        </span>
      )}
    </div>
  );
}

export default function AuthPageView({ mode }: { mode: "login" | "signup" }) {
  const c = COPY[mode];
  const router = useRouter();
  const { authenticated, role: activeRole, loading: authLoading, refreshAuth } = useRole();
  const [portal, setPortal] = useState<"student" | "faculty">("student");
  const [v, setV] = useState({
    name: "",
    username: "",
    email: "",
    password: "",
    college: "VTU Affiliated Engineering College",
    branch: "CSE",
    semester: "5",
    usn: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<"idle" | "loading" | "notice" | "error">("idle");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (typeof window !== "undefined") {
      const p = new URLSearchParams(window.location.search).get("portal");
      if (p === "faculty" || p === "student") {
        setPortal(p);
      }
    }
  }, []);

  // Keep signed-in users signed in and redirect straight to their workspace
  useEffect(() => {
    if (!authLoading && authenticated) {
      router.replace(activeRole === "faculty" ? "/app/faculty" : "/app/dashboard");
    }
  }, [authLoading, authenticated, activeRole, router]);

  const set = (k: string) => (e: any) =>
    setV((s) => ({ ...s, [k]: e.target.value }));

  const validate = () => {
    const e: Record<string, string> = {};
    if (mode === "signup" && v.name.trim().length < 2)
      e.name = "Enter your full name.";
    if (!/^\S+@\S+\.\S+$/.test(v.email.trim()))
      e.email = "Enter a valid email address.";
    if (mode === "signup" && v.password.length < 8)
      e.password = "Use at least 8 characters.";
    if (mode === "login" && !v.password)
      e.password = "Enter your password.";
    return e;
  };

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) return;
    setStatus("loading");
    setMessage("");
    try {
      const res =
        mode === "login"
          ? await auth.login({
              email: v.email.trim(),
              password: v.password,
              portalRole: portal,
            })
          : await auth.signup({
              name: v.name.trim(),
              username: v.username.trim(),
              email: v.email.trim(),
              password: v.password,
              role: portal,
              college: v.college.trim(),
              branch: v.branch,
              semester: Number(v.semester) || 5,
              usn: v.usn.trim().toUpperCase(),
            });

      const syncedUser = await refreshAuth();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("tuto:auth-changed"));
      }
      const targetRole = syncedUser?.role || res?.user?.role || portal;
      router.replace(targetRole === "faculty" ? "/app/faculty" : "/app/dashboard");
      router.refresh();
    } catch (err: any) {
      setStatus("error");
      setMessage(err.message || "Authentication failed.");
    }
  };

  return (
    <section className="auth">
      <div className="auth__intro has-grid">
        <GridBackground />
        <p className="eyebrow">
          {portal === "faculty" ? "Faculty Portal" : "Student Portal"} · {c.eyebrow}
        </p>
        <RevealText as="h1" className="auth__title" text={c.title} />
        <p className="phead__lead">
          {portal === "faculty"
            ? "Monitor topic confusion in real time, publish important questions, and manage VTU learning modules."
            : "Ask step-by-step VTU questions, save private notes, attempt mock tests, and collaborate anonymously."}
        </p>
      </div>

      <form className="auth__form form" onSubmit={submit} noValidate>
        {/* Separate Student / Faculty Portal Selector */}
        <div style={{ marginBottom: 16 }}>
          <label style={{ display: "block", fontSize: 12, fontWeight: 600, marginBottom: 8 }}>
            Select Portal
          </label>
          <div className="seg" role="tablist" aria-label="Account portal">
            <button
              type="button"
              role="tab"
              aria-selected={portal === "student"}
              aria-pressed={portal === "student"}
              onClick={() => {
                setPortal("student");
                setStatus("idle");
                setMessage("");
              }}
            >
              Student {mode === "login" ? "Login" : "Signup"}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={portal === "faculty"}
              aria-pressed={portal === "faculty"}
              onClick={() => {
                setPortal("faculty");
                setStatus("idle");
                setMessage("");
              }}
            >
              Faculty {mode === "login" ? "Login" : "Signup"}
            </button>
          </div>
          {portal === "faculty" && (
            <p className="meta" style={{ marginTop: 8 }}>
              Faculty access requires an authorized institutional faculty email configured by your administrator.
            </p>
          )}
        </div>

        {mode === "signup" && (
          <>
            <Field
              id="name"
              label="Full name"
              autoComplete="name"
              placeholder="e.g. Yusuf Rayyan"
              value={v.name}
              onChange={set("name")}
              error={errors.name}
            />
            <div className="form-grid-2">
              <Field
                id="username"
                label="Username (optional)"
                placeholder="e.g. yusuf_cs"
                value={v.username}
                onChange={set("username")}
              />
              {portal === "student" && (
                <Field
                  id="usn"
                  label="USN (kept strictly private)"
                  placeholder="e.g. 1VT22CS045"
                  value={v.usn}
                  onChange={set("usn")}
                />
              )}
            </div>
          </>
        )}

        <Field
          id="email"
          label={portal === "faculty" ? "Institutional Faculty Email" : "Email"}
          type="email"
          autoComplete="email"
          placeholder={portal === "faculty" ? "professor@vtu.ac.in" : "student@college.edu"}
          value={v.email}
          onChange={set("email")}
          error={errors.email}
        />

        <Field
          id="password"
          label="Password"
          type="password"
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          value={v.password}
          onChange={set("password")}
          error={errors.password}
        />

        {mode === "signup" && (
          <>
            <Field
              id="college"
              label="College / Institution"
              autoComplete="organization"
              value={v.college}
              onChange={set("college")}
              error={errors.college}
            />
            <div className="form-grid-2">
              <Field id="branch" label="Branch">
                <select id="branch" value={v.branch} onChange={set("branch")}>
                  <option value="CSE">CSE</option>
                  <option value="CSE-AIML">CSE (AI &amp; ML)</option>
                </select>
              </Field>
              {portal === "student" && (
                <Field id="semester" label="Semester">
                  <select id="semester" value={v.semester} onChange={set("semester")}>
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                      <option key={s} value={String(s)}>
                        Semester {s}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
            </div>
          </>
        )}

        {status === "error" && (
          <p className="notice notice--error" role="alert">
            {message}
          </p>
        )}

        <button className="btn btn--primary" type="submit" disabled={status === "loading"}>
          {status === "loading" ? "Please wait…" : `${portal === "faculty" ? "Faculty" : "Student"} ${c.cta}`} <ArrowRight />
        </button>

        <p className="meta">
          {c.altText} <Link href={`${c.altTo}?portal=${portal}`}>{c.altLabel}</Link>.
        </p>

        {mode === "signup" && (
          <p className="meta">
            By creating an account you agree to the{" "}
            <Link href="/terms" className="underline">Terms and Conditions</Link> and the{" "}
            <Link href="/privacy" className="underline">Privacy Policy</Link>.
          </p>
        )}
      </form>
    </section>
  );
}
