"use client";

import { useState, useRef, useEffect } from "react";
import {
  Upload,
  RefreshCw,
  Trash2,
  FileText,
  CheckCircle,
  AlertCircle,
  Clock,
  Loader2,
  BookOpen,
  ChevronDown,
} from "lucide-react";
import { apiClient } from "@/lib/apiClient";
import { User } from "@/lib/types";

type DocStatus = "pending" | "processing" | "done" | "failed";
type DocType = "syllabus" | "notes" | "model_qp" | "pyq" | "other";

interface Document {
  id: string;
  original_name: string;
  doc_type: DocType;
  module_number: number | null;
  status: DocStatus;
  error_message?: string;
  total_chunks?: number;
  created_at: string;
  processed_at?: string;
  subjects?: { code: string; name: string; short_name: string; semester: number };
  latest_job?: { status: string; chunks_created?: number; error_message?: string };
}

const SUBJECT_OPTIONS = [
  { code: "BMATS101", label: "M1 — Mathematics-I (Sem 1)" },
  { code: "BMATS201", label: "M2 — Mathematics-II (Sem 2)" },
  { code: "BCS301",   label: "M3 — Mathematics for CS (Sem 3)" },
  { code: "BCS405A",  label: "DMS — Discrete Maths (Sem 4)" },
  { code: "BCS304",   label: "DSA — Data Structures (Sem 3)" },
  { code: "BCS502",   label: "CN — Computer Networks (Sem 5)" },
  { code: "BCS503",   label: "TOC — Theory of Computation (Sem 5)" },
];

const DOC_TYPE_OPTIONS: { value: DocType; label: string }[] = [
  { value: "syllabus",  label: "Syllabus" },
  { value: "notes",     label: "Module Notes" },
  { value: "model_qp",  label: "Model Question Paper" },
  { value: "pyq",       label: "Previous Year Question Paper" },
  { value: "other",     label: "Other" },
];

function StatusBadge({ status }: { status: DocStatus }) {
  const configs: Record<DocStatus, { icon: React.ReactNode; color: string; label: string }> = {
    done:       { icon: <CheckCircle className="w-3.5 h-3.5" />, color: "text-emerald-700 bg-emerald-50 border-emerald-200", label: "Done" },
    processing: { icon: <Loader2 className="w-3.5 h-3.5 animate-spin" />, color: "text-indigo-700 bg-indigo-50 border-indigo-200", label: "Processing" },
    pending:    { icon: <Clock className="w-3.5 h-3.5" />, color: "text-amber-700 bg-amber-50 border-amber-200", label: "Pending" },
    failed:     { icon: <AlertCircle className="w-3.5 h-3.5" />, color: "text-red-700 bg-red-50 border-red-200", label: "Failed" },
  };
  const cfg = configs[status];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${cfg.color}`}>
      {cfg.icon} {cfg.label}
    </span>
  );
}

export default function AdminPage() {
  const [mounted, setMounted] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [ingestingId, setIngestingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [hasFetched, setHasFetched] = useState(false);

  // Upload form state
  const [file, setFile] = useState<File | null>(null);
  const [subjectCode, setSubjectCode] = useState("BCS304");
  const [docType, setDocType] = useState<DocType>("notes");
  const [moduleNumber, setModuleNumber] = useState<string>("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setMounted(true);
    const currentUser = apiClient.getCurrentUser();
    setUser(currentUser);
    if (currentUser && currentUser.role === "faculty") {
      fetchDocuments();
    }
  }, []);

  const fetchDocuments = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/documents");
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error ?? "Failed to load documents.");
      }
      const data = await res.json();
      setDocuments(data.documents ?? []);
      setHasFetched(true);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) { setError("Please select a PDF file."); return; }
    setUploading(true);
    setError(null);
    setSuccess(null);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("subject_code", subjectCode);
      form.append("doc_type", docType);
      if (moduleNumber) form.append("module_number", moduleNumber);

      const res = await fetch("/api/admin/upload", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Upload failed.");

      setSuccess(`Uploaded successfully. Document ID: ${data.document_id}. Click ▶ to ingest.`);
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      await fetchDocuments();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setUploading(false);
    }
  };

  const handleIngest = async (docId: string) => {
    setIngestingId(docId);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch("/api/rag/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ document_id: docId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Ingestion failed.");
      setSuccess(`Ingested ${data.chunks_created} chunks from document.`);
      await fetchDocuments();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setIngestingId(null);
    }
  };

  const handleDelete = async (docId: string, name: string) => {
    if (!confirm(`Delete "${name}" and all its chunks? This cannot be undone.`)) return;
    setDeletingId(docId);
    setError(null);
    try {
      const res = await fetch(`/api/admin/documents?id=${docId}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Delete failed.");
      setDocuments((prev) => prev.filter((d) => d.id !== docId));
      setSuccess("Document deleted.");
    } catch (e: any) {
      setError(e.message);
    } finally {
      setDeletingId(null);
    }
  };

  if (!mounted) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600" />
      </div>
    );
  }

  if (!user || user.role !== "faculty") {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center space-y-2">
          <AlertCircle className="w-10 h-10 text-red-500 mx-auto" />
          <p className="text-slate-700 font-semibold">Faculty access required.</p>
          <a href="/login" className="text-sm text-indigo-600 hover:underline">Go to Login</a>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-10 space-y-10">
      {/* Header */}
      <div className="flex items-center gap-3">
        <BookOpen className="w-7 h-7 text-indigo-600" />
        <div>
          <h1 className="text-2xl font-bold text-slate-900">RAG Admin Panel</h1>
          <p className="text-sm text-slate-500">Upload VTU 2022 study materials · Process chunks · Manage the knowledge base</p>
        </div>
      </div>

      {/* Alerts */}
      {error && (
        <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
          <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="flex items-start gap-2 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm">
          <CheckCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {/* Upload Form */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 shadow-xs">
        <h2 className="text-base font-semibold text-slate-800 flex items-center gap-2">
          <Upload className="w-4 h-4 text-indigo-500" /> Upload Study Material
        </h2>
        <form onSubmit={handleUpload} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {/* Subject */}
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600">Subject *</label>
              <div className="relative">
                <select
                  value={subjectCode}
                  onChange={(e) => setSubjectCode(e.target.value)}
                  className="w-full appearance-none border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-300"
                >
                  {SUBJECT_OPTIONS.map((s) => (
                    <option key={s.code} value={s.code}>{s.label}</option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-2.5 top-2.5 w-4 h-4 text-slate-400" />
              </div>
            </div>
            {/* Doc Type */}
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600">Document Type *</label>
              <div className="relative">
                <select
                  value={docType}
                  onChange={(e) => setDocType(e.target.value as DocType)}
                  className="w-full appearance-none border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-300"
                >
                  {DOC_TYPE_OPTIONS.map((t) => (
                    <option key={t.value} value={t.value}>{t.label}</option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-2.5 top-2.5 w-4 h-4 text-slate-400" />
              </div>
            </div>
            {/* Module Number */}
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600">Module No. (1–5, optional)</label>
              <input
                type="number"
                min={1}
                max={5}
                value={moduleNumber}
                onChange={(e) => setModuleNumber(e.target.value)}
                placeholder="All modules"
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-300"
              />
            </div>
          </div>
          {/* File picker */}
          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-600">PDF File *</label>
            <div
              className="flex items-center gap-3 border-2 border-dashed border-slate-200 rounded-lg p-4 cursor-pointer hover:border-indigo-300 transition-colors"
              onClick={() => fileInputRef.current?.click()}
            >
              <FileText className="w-5 h-5 text-slate-400" />
              <span className="text-sm text-slate-500">
                {file ? file.name : "Click to select a PDF (max 50 MB)"}
              </span>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf"
                className="hidden"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={uploading || !file}
            className="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-300 text-white text-sm font-medium px-5 py-2 rounded-lg transition-colors"
          >
            {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            {uploading ? "Uploading…" : "Upload PDF"}
          </button>
        </form>
      </section>

      {/* Documents Table */}
      <section className="bg-white border border-slate-200 rounded-xl shadow-xs">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <h2 className="text-base font-semibold text-slate-800">Knowledge Base Documents</h2>
          <button
            onClick={fetchDocuments}
            disabled={loading}
            className="inline-flex items-center gap-1.5 text-sm text-indigo-600 hover:text-indigo-800 font-medium"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            {loading ? "Loading…" : "Refresh"}
          </button>
        </div>

        {!hasFetched ? (
          <div className="px-6 py-10 text-center text-sm text-slate-400">
            Click Refresh to load documents.
          </div>
        ) : documents.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-slate-400">
            No documents uploaded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-100">
                <tr>
                  {["Subject", "File", "Type", "Module", "Chunks", "Status", "Actions"].map((h) => (
                    <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-slate-500">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {documents.map((doc) => (
                  <tr key={doc.id} className="hover:bg-slate-50/50">
                    <td className="px-4 py-3">
                      <span className="font-mono text-xs bg-indigo-50 text-indigo-700 px-1.5 py-0.5 rounded">
                        {doc.subjects?.code ?? "—"}
                      </span>
                      <div className="text-xs text-slate-400 mt-0.5">{doc.subjects?.short_name}</div>
                    </td>
                    <td className="px-4 py-3 max-w-[200px]">
                      <span className="text-slate-700 truncate block" title={doc.original_name}>{doc.original_name}</span>
                    </td>
                    <td className="px-4 py-3 text-slate-500 text-xs">{doc.doc_type}</td>
                    <td className="px-4 py-3 text-slate-500 text-xs">{doc.module_number ?? "All"}</td>
                    <td className="px-4 py-3 text-slate-700 font-medium">{doc.total_chunks ?? "—"}</td>
                    <td className="px-4 py-3"><StatusBadge status={doc.status} /></td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        {/* Re-process / Ingest */}
                        <button
                          onClick={() => handleIngest(doc.id)}
                          disabled={ingestingId === doc.id}
                          title="Process / Re-process document"
                          className="p-1.5 rounded-md text-indigo-600 hover:bg-indigo-50 disabled:opacity-50"
                        >
                          {ingestingId === doc.id
                            ? <Loader2 className="w-4 h-4 animate-spin" />
                            : <RefreshCw className="w-4 h-4" />}
                        </button>
                        {/* Delete */}
                        <button
                          onClick={() => handleDelete(doc.id, doc.original_name)}
                          disabled={deletingId === doc.id}
                          title="Delete document and all chunks"
                          className="p-1.5 rounded-md text-red-500 hover:bg-red-50 disabled:opacity-50"
                        >
                          {deletingId === doc.id
                            ? <Loader2 className="w-4 h-4 animate-spin" />
                            : <Trash2 className="w-4 h-4" />}
                        </button>
                      </div>
                      {doc.error_message && (
                        <p className="text-xs text-red-500 mt-1 max-w-[160px] truncate" title={doc.error_message}>
                          {doc.error_message}
                        </p>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
