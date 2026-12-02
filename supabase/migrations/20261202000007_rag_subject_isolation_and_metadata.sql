-- ============================================================
-- TUTO RAG SYSTEM: Strict Subject Isolation, Metadata & User PDF RPC
-- Migration: 20261202000007_rag_subject_isolation_and_metadata.sql
-- ADDITIVE ONLY — safe to run on top of 20261126000005
-- ============================================================

-- 1. Add rich academic metadata columns to documents & chunks
ALTER TABLE public.documents
    ADD COLUMN IF NOT EXISTS university TEXT NOT NULL DEFAULT 'VTU',
    ADD COLUMN IF NOT EXISTS semester   SMALLINT,
    ADD COLUMN IF NOT EXISTS source_name TEXT;

ALTER TABLE public.chunks
    ADD COLUMN IF NOT EXISTS university TEXT NOT NULL DEFAULT 'VTU',
    ADD COLUMN IF NOT EXISTS semester   SMALLINT,
    ADD COLUMN IF NOT EXISTS source_name TEXT;

CREATE INDEX IF NOT EXISTS idx_chunks_subject_scheme_mod
    ON public.chunks(subject_code, scheme, module_number);

-- 2. Harden RLS for user_pdfs so students can ONLY read their own private PDFs
--    (System VTU 2022 docs remain readable by all authenticated users)
DROP POLICY IF EXISTS "Authenticated users can read documents" ON public.documents;
CREATE POLICY "Users read system docs or own uploaded PDFs"
    ON public.documents FOR SELECT
    TO authenticated
    USING (scheme <> 'user_pdf' OR uploaded_by = auth.uid());

DROP POLICY IF EXISTS "Authenticated users can read chunks" ON public.chunks;
CREATE POLICY "Users read system chunks or own PDF chunks"
    ON public.chunks FOR SELECT
    TO authenticated
    USING (
        scheme <> 'user_pdf'
        OR EXISTS (
            SELECT 1 FROM public.documents d
            WHERE d.id = chunks.document_id
              AND d.uploaded_by = auth.uid()
        )
    );

-- 3. Fast pgvector RPC for user-scoped, subject-isolated PDF retrieval
CREATE OR REPLACE FUNCTION public.match_user_pdf_chunks(
    p_query_embedding   vector(768),
    p_user_id           UUID,
    p_subject_code      TEXT DEFAULT NULL,
    p_document_ids      UUID[] DEFAULT NULL,
    p_match_count       INTEGER DEFAULT 6,
    p_min_similarity    FLOAT DEFAULT 0.35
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
    IF p_query_embedding IS NULL THEN
        RAISE EXCEPTION 'query_embedding must not be NULL';
    END IF;
    IF p_user_id IS NULL THEN
        RAISE EXCEPTION 'user_id must not be NULL';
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
    WHERE  d.uploaded_by = p_user_id
      AND  d.scheme      = 'user_pdf'
      AND  d.status      = 'done'
      AND  c.embedding IS NOT NULL
      AND  (p_subject_code IS NULL OR c.subject_code = p_subject_code)
      AND  (p_document_ids IS NULL OR c.document_id = ANY(p_document_ids))
      AND  (1 - (c.embedding <=> p_query_embedding)) >= p_min_similarity
    ORDER BY c.embedding <=> p_query_embedding
    LIMIT  p_match_count;
END;
$$;

REVOKE ALL ON FUNCTION public.match_user_pdf_chunks(vector, UUID, TEXT, UUID[], INTEGER, FLOAT)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.match_user_pdf_chunks(vector, UUID, TEXT, UUID[], INTEGER, FLOAT)
    TO service_role;
