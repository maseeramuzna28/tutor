"use client";

import React, { useEffect, useState } from "react";

/**
 * Lightweight entrance logo reveal using the real TUTO brand logo (/logo.png).
 * Runs once per session and respects prefers-reduced-motion.
 */
export default function DashboardLogoReveal() {
  const [visible, setVisible] = useState(false);
  const [fading, setFading] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (reduced) return;

    const alreadyShown = sessionStorage.getItem("tuto_logo_revealed");
    if (alreadyShown) return;

    sessionStorage.setItem("tuto_logo_revealed", "1");
    setVisible(true);
    const t1 = setTimeout(() => setFading(true), 650);
    const t2 = setTimeout(() => setVisible(false), 1000);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  if (!visible) return null;

  return (
    <div
      aria-hidden="true"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 90,
        background: "var(--night, #120d0d)",
        display: "grid",
        placeItems: "center",
        opacity: fading ? 0 : 1,
        transition: "opacity 0.35s var(--ease, ease)",
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 12,
          transform: fading ? "scale(0.96)" : "scale(1)",
          transition: "transform 0.35s var(--ease, ease)",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/logo-white.png"
          alt="TUTO"
          style={{ width: 72, height: 72, objectFit: "contain" }}
        />
        <span
          style={{
            fontFamily: "var(--font-display), sans-serif",
            fontSize: 22,
            letterSpacing: "0.14em",
            color: "var(--on-night, #f2eeec)",
            fontWeight: 700,
          }}
        >
          TUTO<span style={{ color: "var(--red, #c8102e)" }}>.</span>
        </span>
      </div>
    </div>
  );
}
