"use client";

import { useState } from "react";
import useAsync from "@/hooks/useAsync";
import { courses } from "@/services";
import { timeAgo } from "@/utils/format";

type AdminDoc = {
  id: string;
  original_name: string;
  doc_type: string;
  module_number: number | null;
  status: string;
  total_chunks: number | null;
  error_message: string | null;
  created_at: string;
  subjects?: { code?: string; name?: string } | null;
};

export default function FacultyResourceUpload() {
  const subjectList = useAsync(() => courses.list(), []);
  const docs = useAsync(async () => {
    const res = await fetch("/api/admin/documents", { credentials: "include" });
    const json = await res.json().catch(() => ({}));
    return (json?.data ?? json ?? { documents: [], total: 0 }) as {
      documents: AdminDoc[];
      total: number;
    };
  }, []);

  const [subjectCode, setSubjectCode] = useState("BMATS401");
  const [docType, setDocType] = useState("notes");
  const [moduleNumber, setModuleNumber] = useState("1");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  async function onUploadAndIngest(e: React.FormEvent) {
    e.preventDefault();
    if (!file) {
      setErr("Please choose a PDF file to upload.");
      return;
    }

    setBusy(true);
    setErr("");
    setMsg("");

    try {
      setStage("Uploading PDF to Supabase Storage...");
      const fd = new FormData();
      fd.append("file", file);
      fd.append("subject_code", subjectCode);
      fd.append("doc_type", docType);
      if (moduleNumber) {
        fd.append("module_number", moduleNumber);
      }

      const upRes = await fetch("/api/admin/upload", {
        method: "POST",
        body: fd,
        credentials: "include",
      });
      const upJson = await upRes.json().catch(() => ({}));
      if (!upRes.ok || upJson?.ok === false) {
        throw new Error(upJson?.error || "Upload failed.");
      }

      const documentId = upJson?.data?.document_id ?? upJson?.document_id;
      if (!documentId) {
        throw new Error("Upload succeeded but returned no document_id.");
      }

      setStage("Extracting pages & indexing RAG embeddings...");
      const ingRes = await fetch("/api/rag/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ document_id: documentId }),
        credentials: "include",
      });
      const ingJson = await ingRes.json().catch(() => ({}));
      if (!ingRes.ok || ingJson?.ok === false) {
        throw new Error(ingJson?.error || "RAG ingestion failed.");
      }

      const chunksCreated = ingJson?.data?.chunks_created ?? ingJson?.chunks_created ?? 0;
      setMsg(`Uploaded and indexed ${chunksCreated} RAG chunks for ${subjectCode}.`);
      setFile(null);
      docs.reload();
    } catch (e: any) {
      setErr(e?.message || "Failed to process learning resource.");
    } finally {
      setBusy(false);
      setStage("");
    }
  }

  async function onDeleteDoc(id: string) {
    try {
      await fetch(`/api/admin/documents?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
        credentials: "include",
      });
      docs.reload();
    } catch {
      /* ignore */
    }
  }

  const availableSubjects = (subjectList.data || []) as Array<{ id: string; code?: string; name: string }>;

  return (
    <section
      className="card"
      style={{ maxWidth: "46rem", marginTop: "2rem" }}
      aria-labelledby="cu-upload-title"
    >
      <p className="card__label">VTU RAG Knowledge Base</p>
      <h2 id="cu-upload-title" className="section-title" style={{ marginBottom: 6 }}>
        Upload Learning Resource (PDF)
      </h2>
      <p className="card__text" style={{ marginBottom: 16 }}>
        Upload syllabus copies, module notes, model papers, or PYQs. Uploaded PDFs are
        automatically chunked page-by-page and indexed for VTU RAG Mode.
      </p>

      <form onSubmit={onUploadAndIngest} className="stack">
        <div className="row" style={{ gap: 12, flexWrap: "wrap" }}>
          <div className="field" style={{ flex: "1 1 220px" }}>
            <label htmlFor="res-sub">Subject</label>
            <select
              id="res-sub"
              value={subjectCode}
              onChange={(e) => setSubjectCode(e.target.value)}
            >
              {availableSubjects.length > 0 ? (
                availableSubjects.map((s) => (
                  <option key={s.id} value={s.code || s.id}>
                    {s.name}
                  </option>
                ))
              ) : (
                <>
                  <option value="BMATS401">BMATS401 — Mathematics IV</option>
                  <option value="BCS401">BCS401 — Analysis & Design of Algorithms</option>
                  <option value="BCS402">BCS402 — Microcontrollers</option>
                  <option value="BCS403">BCS403 — Database Management Systems</option>
                </>
              )}
            </select>
          </div>

          <div className="field" style={{ flex: "1 1 140px" }}>
            <label htmlFor="res-type">Resource Type</label>
            <select
              id="res-type"
              value={docType}
              onChange={(e) => setDocType(e.target.value)}
            >
              <option value="notes">Module Notes</option>
              <option value="syllabus">Syllabus</option>
              <option value="model_qp">Model Question Paper</option>
              <option value="pyq">Previous Year Paper</option>
              <option value="other">Other Reference</option>
            </select>
          </div>

          <div className="field" style={{ flex: "0 1 110px" }}>
            <label htmlFor="res-mod">Module</label>
            <select
              id="res-mod"
              value={moduleNumber}
              onChange={(e) => setModuleNumber(e.target.value)}
            >
              <option value="1">Module 1</option>
              <option value="2">Module 2</option>
              <option value="3">Module 3</option>
              <option value="4">Module 4</option>
              <option value="5">Module 5</option>
              <option value="">All Modules</option>
            </select>
          </div>
        </div>

        <div className="field">
          <label htmlFor="res-file">PDF File (max 50 MB)</label>
          <input
            id="res-file"
            type="file"
            accept="application/pdf,.pdf"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
          />
        </div>

        {stage && (
          <p className="meta" role="status">
            {stage}
          </p>
        )}
        {msg && (
          <p className="notice notice--ok" role="status">
            {msg}
          </p>
        )}
        {err && (
          <p className="notice notice--error" role="alert">
            {err}
          </p>
        )}

        <div>
          <button className="btn btn--primary" type="submit" disabled={busy}>
            {busy ? "Processing PDF..." : "Upload & Index for VTU RAG"}
          </button>
        </div>
      </form>

      {docs.data?.documents && docs.data.documents.length > 0 && (
        <div style={{ marginTop: 22 }}>
          <h3 className="card__label" style={{ marginBottom: 10 }}>
            Indexed VTU Materials ({docs.data.total})
          </h3>
          <div className="stack" style={{ gap: 8 }}>
            {docs.data.documents.slice(0, 8).map((d) => (
              <div
                key={d.id}
                className="row"
                style={{
                  justifyContent: "space-between",
                  padding: "8px 12px",
                  border: "1px solid var(--border)",
                  borderRadius: 8,
                }}
              >
                <div>
                  <strong style={{ fontSize: "0.9rem" }}>{d.original_name}</strong>
                  <p className="meta" style={{ margin: 0 }}>
                    {d.subjects?.code || "VTU"} · {d.doc_type}
                    {d.module_number ? ` · M${d.module_number}` : ""} ·{" "}
                    {d.status === "done"
                      ? `${d.total_chunks ?? 0} chunks indexed`
                      : d.status}{" "}
                    · {timeAgo(d.created_at)}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={() => onDeleteDoc(d.id)}
                  aria-label={`Delete ${d.original_name}`}
                >
                  Delete
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
