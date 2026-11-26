-- ============================================================
-- TUTO RAG SYSTEM: pgvector + Core Tables
-- Migration: 20261126000003_rag_pgvector.sql
-- ADDITIVE ONLY — does not touch existing tables or data
-- Apply AFTER 20261023000002_ai_rate_limits.sql
-- ============================================================

-- Enable pgvector extension
CREATE EXTENSION IF NOT EXISTS vector;

-- ============================================================
-- 1. SUBJECTS TABLE
-- One row per VTU subject (not per branch copy)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.subjects (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code            TEXT NOT NULL UNIQUE,          -- e.g. 'BCS304'
    name            TEXT NOT NULL,                 -- e.g. 'Data Structures and Applications'
    short_name      TEXT NOT NULL,                 -- e.g. 'DSA'
    semester        SMALLINT NOT NULL,             -- 1–8
    scheme          TEXT NOT NULL DEFAULT '2022',  -- '2022'
    description     TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_subjects_code ON public.subjects(code);
CREATE INDEX IF NOT EXISTS idx_subjects_scheme ON public.subjects(scheme);

-- Seed the 7 approved subjects (idempotent)
INSERT INTO public.subjects (code, name, short_name, semester, scheme) VALUES
    ('BMATS101', 'Mathematics for CSE Stream-I',           'M1',  1, '2022'),
    ('BMATS201', 'Mathematics for CSE Stream-II',          'M2',  2, '2022'),
    ('BCS301',   'Mathematics for Computer Science',        'M3',  3, '2022'),
    ('BCS405A',  'Discrete Mathematical Structures',        'DMS', 4, '2022'),
    ('BCS304',   'Data Structures and Applications',        'DSA', 3, '2022'),
    ('BCS502',   'Computer Networks',                       'CN',  5, '2022'),
    ('BCS503',   'Theory of Computation',                   'TOC', 5, '2022')
ON CONFLICT (code) DO NOTHING;

-- ============================================================
-- 2. BRANCH_SUBJECT_MAP TABLE
-- Maps which branches share each subject (all 7 share CSE+AIML)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.branch_subject_map (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subject_id      UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
    branch          TEXT NOT NULL CHECK (branch IN ('CSE', 'CSE-AIML')),
    CONSTRAINT uq_branch_subject UNIQUE (subject_id, branch)
);

CREATE INDEX IF NOT EXISTS idx_bsm_subject ON public.branch_subject_map(subject_id);
CREATE INDEX IF NOT EXISTS idx_bsm_branch  ON public.branch_subject_map(branch);

-- Seed branch mappings for all 7 subjects (both branches for all)
INSERT INTO public.branch_subject_map (subject_id, branch)
SELECT s.id, b.branch
FROM   public.subjects s
CROSS  JOIN (VALUES ('CSE'), ('CSE-AIML')) AS b(branch)
WHERE  s.scheme = '2022'
ON CONFLICT (subject_id, branch) DO NOTHING;

-- ============================================================
-- 3. DOCUMENTS TABLE
-- One row per uploaded PDF/file
-- ============================================================
CREATE TABLE IF NOT EXISTS public.documents (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subject_id      UUID NOT NULL REFERENCES public.subjects(id) ON DELETE RESTRICT,
    -- Storage reference
    storage_path    TEXT NOT NULL UNIQUE,          -- Supabase Storage path in study-materials bucket
    original_name   TEXT NOT NULL,
    file_size_bytes BIGINT,
    -- Classification
    doc_type        TEXT NOT NULL CHECK (doc_type IN ('syllabus', 'notes', 'model_qp', 'pyq', 'other')),
    module_number   SMALLINT,                      -- NULL = covers all modules; 1–5 = specific module
    scheme          TEXT NOT NULL DEFAULT '2022',
    -- Upload metadata
    uploaded_by     UUID REFERENCES public.users(id) ON DELETE SET NULL,
    -- Processing state
    status          TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'processing', 'done', 'failed')),
    error_message   TEXT,
    total_pages     INTEGER,
    total_chunks    INTEGER,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    processed_at    TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_documents_subject    ON public.documents(subject_id);
CREATE INDEX IF NOT EXISTS idx_documents_status     ON public.documents(status);
CREATE INDEX IF NOT EXISTS idx_documents_scheme     ON public.documents(scheme);
CREATE INDEX IF NOT EXISTS idx_documents_doc_type   ON public.documents(doc_type);

-- ============================================================
-- 4. CHUNKS TABLE (with pgvector embedding)
-- One row per text chunk extracted from a document
-- embedding dimension: 768 (Gemini text-embedding-004)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.chunks (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id     UUID NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
    subject_id      UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
    -- Content
    content         TEXT NOT NULL,
    content_tokens  INTEGER,                       -- approximate token count
    -- Positional metadata
    page_number     INTEGER,                       -- page within the PDF (NULL if unknown)
    module_number   SMALLINT,                      -- module this chunk belongs to (NULL if unknown)
    chunk_index     INTEGER NOT NULL,              -- sequential index within the document
    -- Classification passthrough (for filtering without JOIN)
    subject_code    TEXT NOT NULL,
    scheme          TEXT NOT NULL DEFAULT '2022',
    doc_type        TEXT NOT NULL,
    -- Vector embedding (768-dim, Gemini text-embedding-004)
    embedding       vector(768),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chunks_document    ON public.chunks(document_id);
CREATE INDEX IF NOT EXISTS idx_chunks_subject     ON public.chunks(subject_id);
CREATE INDEX IF NOT EXISTS idx_chunks_subject_code ON public.chunks(subject_code);
CREATE INDEX IF NOT EXISTS idx_chunks_scheme      ON public.chunks(scheme);

-- HNSW index for fast approximate nearest-neighbour cosine search
-- m=16, ef_construction=64 are safe defaults for up to ~1M vectors
CREATE INDEX IF NOT EXISTS idx_chunks_embedding_hnsw
    ON public.chunks
    USING hnsw (embedding vector_cosine_ops)
    WITH (m = 16, ef_construction = 64);

-- ============================================================
-- 5. INGESTION_JOBS TABLE
-- Tracks each ingestion run for idempotency and retry logic
-- ============================================================
CREATE TABLE IF NOT EXISTS public.ingestion_jobs (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id     UUID NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
    triggered_by    UUID REFERENCES public.users(id) ON DELETE SET NULL,
    status          TEXT NOT NULL DEFAULT 'queued'
                    CHECK (status IN ('queued', 'running', 'done', 'failed')),
    attempt_number  SMALLINT NOT NULL DEFAULT 1,
    started_at      TIMESTAMPTZ,
    finished_at     TIMESTAMPTZ,
    error_message   TEXT,
    chunks_created  INTEGER,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ingestion_jobs_document ON public.ingestion_jobs(document_id);
CREATE INDEX IF NOT EXISTS idx_ingestion_jobs_status   ON public.ingestion_jobs(status);

-- ============================================================
-- 6. VECTOR SIMILARITY SEARCH RPC
-- Called server-side only (service_role). Students never call this directly.
-- Filters by subject_code AND scheme. Optionally filters by module.
-- Returns top k chunks by cosine similarity.
-- ============================================================
CREATE OR REPLACE FUNCTION public.match_chunks(
    p_query_embedding   vector(768),
    p_subject_code      TEXT,
    p_scheme            TEXT DEFAULT '2022',
    p_module_number     SMALLINT DEFAULT NULL,
    p_match_count       INTEGER DEFAULT 8,
    p_min_similarity    FLOAT DEFAULT 0.3
)
RETURNS TABLE (
    id              UUID,
    document_id     UUID,
    subject_code    TEXT,
    content         TEXT,
    page_number     INTEGER,
    module_number   SMALLINT,
    doc_type        TEXT,
    original_name   TEXT,
    similarity      FLOAT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    -- Validate inputs to prevent misuse
    IF p_query_embedding IS NULL THEN
        RAISE EXCEPTION 'query_embedding must not be NULL';
    END IF;
    IF p_subject_code IS NULL OR LENGTH(TRIM(p_subject_code)) = 0 THEN
        RAISE EXCEPTION 'subject_code must not be empty';
    END IF;
    IF p_match_count < 1 OR p_match_count > 50 THEN
        RAISE EXCEPTION 'match_count must be between 1 and 50';
    END IF;

    RETURN QUERY
    SELECT
        c.id,
        c.document_id,
        c.subject_code,
        c.content,
        c.page_number,
        c.module_number,
        c.doc_type,
        d.original_name,
        1 - (c.embedding <=> p_query_embedding) AS similarity
    FROM   public.chunks c
    JOIN   public.documents d ON d.id = c.document_id
    WHERE  c.subject_code = p_subject_code
      AND  c.scheme       = p_scheme
      AND  d.status       = 'done'
      AND  c.embedding IS NOT NULL
      AND  (p_module_number IS NULL OR c.module_number = p_module_number)
      AND  (1 - (c.embedding <=> p_query_embedding)) >= p_min_similarity
    ORDER BY c.embedding <=> p_query_embedding
    LIMIT  p_match_count;
END;
$$;

-- Restrict match_chunks: only service_role may call it (students cannot)
REVOKE ALL ON FUNCTION public.match_chunks(vector, TEXT, TEXT, SMALLINT, INTEGER, FLOAT)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.match_chunks(vector, TEXT, TEXT, SMALLINT, INTEGER, FLOAT)
    TO service_role;
