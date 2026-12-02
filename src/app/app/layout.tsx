import React from "react";
import AppShell from "@/components/App/AppShell";

export const metadata = {
  title: "TUTO — Student & Faculty Workspace",
  description: "AI-powered academic teaching, VTU RAG Tutor, Confusion Map, and RUSH HOURS workspace.",
};

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
