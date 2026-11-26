-- ============================================================
-- TUTO RAG SYSTEM: Embedding model metadata columns
-- Migration: 20261126000005_rag_embedding_model_meta.sql
-- ADDITIVE ONLY — adds two nullable columns to chunks table
-- Apply AFTER 20261126000004_rag_rls.sql
-- ============================================================
--
-- Why: The embedding model changed from text-embedding-004 (768-dim)
-- to gemini-embedding-2 (768-dim via MRL). Storing the model name
-- and dimension on each chunk makes it possible to detect which
-- chunks need re-embedding when the model or dimension changes.
--
-- Re-embed procedure (if model or dimension ever changes):
--   1. Update GEMINI_EMBEDDING_MODEL and GEMINI_EMBEDDING_DIM in .env.local
--   2. Run: DELETE FROM public.chunks;  -- wipes all embeddings
--   3. Re-ingest every document via the admin panel (▶ button per doc)
--   4. Update this migration file and PROGRESS.md with new model + dim.
-- ============================================================

-- Add embedding metadata columns (nullable — existing rows get NULL until re-ingested)
ALTER TABLE public.chunks
    ADD COLUMN IF NOT EXISTS embedding_model TEXT,   -- e.g. 'gemini-embedding-2'
    ADD COLUMN IF NOT EXISTS embedding_dim   INTEGER; -- e.g. 768

-- Update comment on embedding column to reflect new model
COMMENT ON COLUMN public.chunks.embedding IS
  'Vector(768) — gemini-embedding-2 MRL at outputDimensionality=768. '
  'Cosine similarity via pgvector. '
  'If model or dim changes, delete all chunks and re-ingest.';

COMMENT ON COLUMN public.chunks.embedding_model IS
  'Gemini embedding model ID used to generate this chunk''s embedding. '
  'e.g. gemini-embedding-2. Used to detect stale embeddings.';

COMMENT ON COLUMN public.chunks.embedding_dim IS
  'Output dimensionality requested from the embedding model (e.g. 768). '
  'Must match the vector(N) column type. Same value everywhere.';
