// RAG System TypeScript Types
// All types for the VTU RAG pipeline: subjects, documents, chunks, ingestion

export type VTUScheme = '2022';
export type VTUBranch = 'CSE' | 'CSE-AIML';
export type VTUMarksMode = 'auto' | 2 | 5 | 6 | 8 | 10;
export type DocType = 'syllabus' | 'notes' | 'model_qp' | 'pyq' | 'other';
export type DocumentStatus = 'pending' | 'processing' | 'done' | 'failed';
export type IngestionJobStatus = 'queued' | 'running' | 'done' | 'failed';

export interface EstimatedMarkItem {
  section: string;
  marks: number;
}

// ---- Subjects ----

export interface Subject {
  id: string;
  code: string;          // e.g. 'BCS304'
  name: string;          // e.g. 'Data Structures and Applications'
  short_name: string;    // e.g. 'DSA'
  semester: number;
  scheme: VTUScheme;
  description?: string;
  created_at: string;
}

export interface BranchSubjectMap {
  id: string;
  subject_id: string;
  branch: VTUBranch;
}

// ---- Documents ----

export interface RAGDocument {
  id: string;
  subject_id: string;
  storage_path: string;   // Supabase Storage path
  original_name: string;
  file_size_bytes?: number;
  doc_type: DocType;
  module_number?: number; // null = all modules
  scheme: VTUScheme;
  uploaded_by?: string;
  status: DocumentStatus;
  error_message?: string;
  total_pages?: number;
  total_chunks?: number;
  created_at: string;
  processed_at?: string;
  // Joined
  subject?: Subject;
}

// ---- Chunks ----

export interface Chunk {
  id: string;
  document_id: string;
  subject_id: string;
  content: string;
  content_tokens?: number;
  page_number?: number;
  module_number?: number;
  chunk_index: number;
  subject_code: string;
  scheme: VTUScheme;
  doc_type: DocType;
  // embedding: vector(768) — not returned to client
  created_at: string;
}

// ---- Retrieval ----

export interface RetrievedChunk {
  id: string;
  document_id: string;
  subject_code: string;
  content: string;
  page_number?: number;
  module_number?: number;
  doc_type: DocType;
  original_name: string;   // PDF filename for citation
  similarity: number;      // cosine similarity 0–1
}

export interface RAGContext {
  chunks: RetrievedChunk[];
  subject_code: string;
  branch: VTUBranch;
  retrieved_at: string;
}

// ---- Ingestion ----

export interface IngestionJob {
  id: string;
  document_id: string;
  triggered_by?: string;
  status: IngestionJobStatus;
  attempt_number: number;
  started_at?: string;
  finished_at?: string;
  error_message?: string;
  chunks_created?: number;
  created_at: string;
}

// ---- Chunking ----

export interface RawChunk {
  content: string;
  page_number?: number;
  module_number?: number;
  chunk_index: number;
}

// ---- API Request/Response Extensions ----

/** Extended solve request with RAG branch+subject context */
export interface RAGSolveRequest {
  question: string;
  style?: 'simpler' | 'analogy' | 'worked_example';
  conversation?: { role: 'user' | 'assistant'; content: string }[];
  branch?: VTUBranch;        // e.g. 'CSE-AIML'
  subject_code?: string;     // e.g. 'BCS304' — if provided, RAG is activated
  module_number?: number;    // optional further scope
  marks?: VTUMarksMode;      // 'auto' | 2 | 5 | 8 | 10
}

/** Source citation returned with a RAG-grounded answer */
export interface SourceCitation {
  document_name: string;   // e.g. 'BCS304_DSA_Module2_Notes.pdf'
  page_number?: number;
  subject_code: string;
  similarity: number;
}

/** Extended solve response with RAG citations */
export interface RAGSolveResponse {
  intent: string;
  topic: string;
  response: string;
  spoken_answer?: string;
  steps?: object[];
  concept?: string;
  root_cause?: string;
  refresher?: string;
  subject?: string;
  disclaimer?: string;
  // RAG-specific additions
  grounded: boolean;              // true if RAG context was used
  abstained: boolean;             // true if answer was refused due to no evidence
  citations?: SourceCitation[];   // sources cited
  rag_subject_code?: string;
  rag_branch?: VTUBranch;
  fallback_used?: boolean;        // true if fallback model was engaged
  note?: string;                  // e.g. "Quick answer mode: this answer was generated with a faster model."
  model_used?: string;            // model ID that produced the response
  marks?: VTUMarksMode;
  estimated_marks_distribution?: EstimatedMarkItem[];
  is_official_marking_scheme?: boolean;
  duration_ms?: number;
}

// ---- Admin ----

export interface IngestRequest {
  document_id: string;    // ID of an already-uploaded document record
}

export interface IngestResponse {
  job_id: string;
  document_id: string;
  status: IngestionJobStatus;
  chunks_created?: number;
  error?: string;
}

export interface AdminDocumentView extends RAGDocument {
  subject: Subject;
  latest_job?: IngestionJob;
}
