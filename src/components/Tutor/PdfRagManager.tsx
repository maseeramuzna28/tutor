"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ArrowRight } from "@/components/Icons";

export interface UserPdfDoc {
  id: string;
  original_name: string;
  file_size_bytes: number | null;
  total_pages: number | null;
  total_chunks: number | null;
  status: "pending" | "processing" | "done" | "failed";
  error_message?: string | null;
  created_at: string;
  subject_code?: string;
  subject_short?: string;
}

interface PdfRagManagerProps {
  subjectCode?: string;
  selectedIds: string[];
  onSelectionChange: (docs: UserPdfDoc[]) => void;
  onAskReady: () => void;
}

type UploadStage = "idle" | "uploading" | "extracting" | "indexing" | "ready" | "error";

export default function PdfRagManager({
  subjectCode = "BCS503",
  selectedIds,
  onSelectionChange,
  onAskReady,
}: PdfRagManagerProps) {
  const [docs, setDocs] = useState<UserPdfDoc[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [stage, setStage] = useState<UploadStage>("idle");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [lastFile, setLastFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const loadDocs = useCallback(async () => {
    try {
      const res = await fetch("/api/tutor/pdfs", { credentials: "include", cache: "no-store" });
      if (!res.ok) return;
      const json = await res.json();
      const list: UserPdfDoc[] = Array.isArray(json) ? json : json?.data || [];
      setDocs(list);
      return list;
    } catch {
      return [];
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    loadDocs();
  }, [loadDocs]);

  // Poll any background-processing large PDFs every 2.5s
  useEffect(() => {
    const hasProcessing = docs.some((d) => d.status === "processing" || d.status === "pending");
    if (!hasProcessing) return;
    const timer = setInterval(() => {
      loadDocs();
    }, 2500);
    return () => clearInterval(timer);
  }, [docs, loadDocs]);

  const toggleSelect = (doc: UserPdfDoc) => {
    if (doc.status !== "done") return;
    const exists = selectedIds.includes(doc.id);
    const nextIds = exists
      ? selectedIds.filter((id) => id !== doc.id)
      : [...selectedIds, doc.id];
    onSelectionChange(docs.filter((d) => nextIds.includes(d.id)));
  };

  const uploadFile = async (file: File) => {
    setLastFile(file);
    setError("");
    setNotice("");

    const isPdf = file.name.toLowerCase().endsWith(".pdf") || file.type === "application/pdf";
    if (!isPdf) {
      setStage("error");
      setError("Invalid file type. Please upload a PDF (.pdf) file only.");
      return;
    }
    if (file.size === 0 || file.size > 50 * 1024 * 1024) {
      setStage("error");
      setError("PDF file size must be between 1 byte and 50 MB.");
      return;
    }

    try {
      setStage("uploading");
      setProgress(25);
      const fd = new FormData();
      fd.append("file", file);
      if (subjectCode) fd.append("subject_code", subjectCode);

      const stageTimer1 = setTimeout(() => {
        setStage((s) => (s === "uploading" ? "extracting" : s));
        setProgress((p) => (p < 55 ? 55 : p));
      }, 600);
      const stageTimer2 = setTimeout(() => {
        setStage((s) => (s === "extracting" || s === "uploading" ? "indexing" : s));
        setProgress((p) => (p < 80 ? 80 : p));
      }, 1500);

      const res = await fetch("/api/tutor/pdfs", {
        method: "POST",
        credentials: "include",
        body: fd,
      });
      clearTimeout(stageTimer1);
      clearTimeout(stageTimer2);

      const json = await res.json().catch(() => ({}));
      if (!res.ok || json?.error) {
        throw new Error(json?.error || `Upload failed (${res.status}).`);
      }

      const payload = json?.data ?? json;
      const doc: UserPdfDoc | undefined = payload?.document;
      const updated = (await loadDocs()) || [];

      if (payload?.duplicate) {
        setStage("ready");
        setProgress(100);
        setNotice(`"${file.name}" was already indexed (hash matched) — activated without duplicate indexing.`);
      } else if (payload?.background) {
        setStage("indexing");
        setProgress(85);
        setNotice(`"${file.name}" uploaded. Large PDF indexing is running in the background...`);
      } else {
        setStage("ready");
        setProgress(100);
        setNotice(`"${file.name}" indexed (${doc?.total_chunks ?? 0} chunks across ${doc?.total_pages ?? 1} pages).`);
      }

      if (doc && doc.status === "done") {
        const nextIds = Array.from(new Set([...selectedIds, doc.id]));
        onSelectionChange(updated.filter((d) => nextIds.includes(d.id)));
      }
    } catch (err: any) {
      setStage("error");
      setProgress(0);
      setError(err?.message || "Failed to upload and index PDF.");
    }
  };

  const deletePdf = async (doc: UserPdfDoc) => {
    try {
      const res = await fetch(`/api/tutor/pdfs?id=${encodeURIComponent(doc.id)}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) return;
      const remaining = docs.filter((d) => d.id !== doc.id);
      setDocs(remaining);
      if (selectedIds.includes(doc.id)) {
        const nextIds = selectedIds.filter((id) => id !== doc.id);
        onSelectionChange(remaining.filter((d) => nextIds.includes(d.id)));
      }
    } catch {}
  };

  const stageLabel: Record<UploadStage, string> = {
    idle: "",
    uploading: "1/4 Uploading PDF...",
    extracting: "2/4 Extracting pages & running OCR if scanned...",
    indexing: "3/4 Chunking & indexing pgvector embeddings...",
    ready: "4/4 Ready for PDF-only Q&A",
    error: "Upload failed",
  };

  return (
    <div style={{ maxWidth: "52rem", display: "grid", gap: 18 }}>
      <p className="meta" style={{ margin: 0 }}>
        Upload your PDF notes, textbooks, or question banks. TUTO extracts pages (with automatic OCR for scanned PDFs), splits overlapping chunks, and indexes vectors privately for your account only.
      </p>

      {/* Drag & Drop Upload Box */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          const f = e.dataTransfer.files?.[0];
          if (f) uploadFile(f);
        }}
        style={{
          padding: 24,
          border: `2px dashed ${dragOver ? "#00A3A3" : "#1B2A5C"}`,
          background: dragOver ? "#E6F4FF" : "var(--surface, #fcfcfb)",
          borderRadius: 6,
          textAlign: "center",
        }}
      >
        <p style={{ margin: "0 0 10px", fontWeight: 600, color: "#1B2A5C" }}>
          Drag &amp; drop a PDF here, or select a file (max 50 MB)
        </p>
        <input
          id="pdf-rag-file"
          type="file"
          accept=".pdf,application/pdf"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) uploadFile(f);
            e.target.value = "";
          }}
        />
      </div>

      {/* Progress Bar & Status */}
      {stage !== "idle" && stage !== "error" && (
        <div className="card" style={{ borderLeft: "4px solid #00A3A3", padding: "12px 16px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
            <span>{stageLabel[stage]}</span>
            <span>{progress}%</span>
          </div>
          <div className="bar">
            <span style={{ ["--w" as any]: progress, background: "#00A3A3" }} />
          </div>
        </div>
      )}

      {notice && <p className="notice notice--ok" role="status">{notice}</p>}

      {error && (
        <div className="notice notice--error" role="alert" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span>{error}</span>
          {lastFile && (
            <button type="button" className="btn btn--sm" onClick={() => uploadFile(lastFile)}>
              Retry Upload
            </button>
          )}
        </div>
      )}

      {/* User's Multi-PDF Library */}
      <div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
          <h3 className="card__label" style={{ margin: 0 }}>
            My Indexed PDFs ({docs.length})
          </h3>
          {selectedIds.length > 0 && (
            <button type="button" className="btn btn--primary btn--sm" onClick={onAskReady}>
              Ask Questions from Selected PDF ({selectedIds.length}) <ArrowRight size={14} />
            </button>
          )}
        </div>

        {loadingList && <p className="meta">Loading your PDFs...</p>}
        {!loadingList && docs.length === 0 && (
          <p className="meta">No PDFs uploaded yet. Upload a PDF above to start PDF-only RAG Q&amp;A.</p>
        )}

        <div style={{ display: "grid", gap: 8 }}>
          {docs.map((doc) => {
            const isSelected = selectedIds.includes(doc.id);
            return (
              <div
                key={doc.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 10,
                  padding: "10px 14px",
                  border: isSelected ? "1.5px solid #1B2A5C" : "1px solid var(--rule, #cfccc7)",
                  background: isSelected ? "#E6F4FF" : "var(--surface, #fcfcfb)",
                  borderRadius: 6,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <strong style={{ fontSize: 14, color: "#1B2A5C" }}>{doc.original_name}</strong>
                  <p className="meta" style={{ margin: "2px 0 0" }}>
                    {doc.status === "done"
                      ? `Ready · ${doc.total_pages ?? 1} pages · ${doc.total_chunks ?? 0} chunks`
                      : doc.status === "processing" || doc.status === "pending"
                      ? "Indexing in background..."
                      : `Failed: ${doc.error_message || "Unknown error"}`}
                  </p>
                </div>

                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  {doc.status === "done" && (
                    <button
                      type="button"
                      className={isSelected ? "btn btn--primary btn--sm" : "btn btn--sm"}
                      onClick={() => toggleSelect(doc)}
                    >
                      {isSelected ? "Active" : "Use PDF"}
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-text"
                    onClick={() => deletePdf(doc)}
                    aria-label={`Delete ${doc.original_name}`}
                  >
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
