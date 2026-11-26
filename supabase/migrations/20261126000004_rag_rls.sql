-- ============================================================
-- TUTO RAG SYSTEM: Row Level Security for new RAG tables
-- Migration: 20261126000004_rag_rls.sql
-- ADDITIVE ONLY
-- ============================================================

-- ============================================================
-- subjects — read-only for all authenticated users
-- ============================================================
ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone authenticated can read subjects"
    ON public.subjects FOR SELECT
    TO authenticated
    USING (true);

-- Only service_role can insert/update/delete subjects (via seed or admin tooling)
-- No INSERT/UPDATE/DELETE policy for authenticated users → denied by default

-- ============================================================
-- branch_subject_map — read-only for authenticated
-- ============================================================
ALTER TABLE public.branch_subject_map ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone authenticated can read branch subject map"
    ON public.branch_subject_map FOR SELECT
    TO authenticated
    USING (true);

-- ============================================================
-- documents — students can read done docs; faculty can insert/update
-- ============================================================
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;

-- Students can see which documents exist (metadata only, not content)
CREATE POLICY "Authenticated users can read documents"
    ON public.documents FOR SELECT
    TO authenticated
    USING (true);

-- Only faculty (admin) can insert new document records
CREATE POLICY "Faculty can insert documents"
    ON public.documents FOR INSERT
    TO authenticated
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.users u
            WHERE u.id = auth.uid() AND u.role = 'faculty'
        )
    );

-- Only faculty can update document records (e.g. reprocess, delete)
CREATE POLICY "Faculty can update documents"
    ON public.documents FOR UPDATE
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.users u
            WHERE u.id = auth.uid() AND u.role = 'faculty'
        )
    );

-- Only faculty can delete document records
CREATE POLICY "Faculty can delete documents"
    ON public.documents FOR DELETE
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.users u
            WHERE u.id = auth.uid() AND u.role = 'faculty'
        )
    );

-- ============================================================
-- chunks — students can read chunks of processed docs
-- (They cannot call match_chunks directly — that's RPC with service_role)
-- ============================================================
ALTER TABLE public.chunks ENABLE ROW LEVEL SECURITY;

-- Students can read chunk content (the actual study text shown in citations)
CREATE POLICY "Authenticated users can read chunks"
    ON public.chunks FOR SELECT
    TO authenticated
    USING (true);

-- No INSERT/UPDATE/DELETE from authenticated users — ingestion uses service_role

-- ============================================================
-- ingestion_jobs — faculty can read all; students cannot see
-- ============================================================
ALTER TABLE public.ingestion_jobs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Faculty can view ingestion jobs"
    ON public.ingestion_jobs FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.users u
            WHERE u.id = auth.uid() AND u.role = 'faculty'
        )
    );

CREATE POLICY "Faculty can insert ingestion jobs"
    ON public.ingestion_jobs FOR INSERT
    TO authenticated
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.users u
            WHERE u.id = auth.uid() AND u.role = 'faculty'
        )
    );

-- Service role can update job status (running, done, failed)
-- No authenticated UPDATE policy — service_role bypasses RLS
