"use client";

import React from "react";
import Link from "next/link";
import { useRole, Role } from "@/context/RoleContext";
import { AccessNote, Loading } from "../ui/States";

export default function RequireRole({
  role: needed,
  children,
}: {
  role?: Role | Role[];
  children: React.ReactNode;
}) {
  const { role, authenticated, loading } = useRole();
  const allowedRoles = needed ? (Array.isArray(needed) ? needed : [needed]) : ["student", "faculty"];
  const primaryNeeded = allowedRoles[0];

  if (loading) {
    return (
      <div className="app-body">
        <Loading label="Verifying your session..." />
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="app-body">
        <div className="state" style={{ maxWidth: "36rem" }}>
          <p className="state__title">Sign in required for {primaryNeeded} access</p>
          <p style={{ marginTop: 6, marginBottom: 16 }}>
            Please sign in with your {primaryNeeded} account to access your personalized workspace, saved notes, and real-time classroom data.
          </p>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <Link className="btn btn--primary btn--sm" href={`/login?portal=${primaryNeeded}`}>
              {primaryNeeded === "faculty" ? "Faculty Login" : "Student Login"}
            </Link>
            <Link className="btn btn--sm" href={`/signup?portal=${primaryNeeded}`}>
              Create {primaryNeeded === "faculty" ? "Faculty" : "Student"} Account
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return allowedRoles.includes(role) ? <>{children}</> : <AccessNote needs={primaryNeeded} />;
}
