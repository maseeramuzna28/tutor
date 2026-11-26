// POST /api/rag/ingest — Trigger ingestion for an already-uploaded document
// Faculty only. Extracts text, chunks, embeds, and stores in Supabase.
// Idempotent: re-running on a done document re-processes (deletes old chunks first).

import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/errors';
import { getAuthContext } from '@/lib/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { extractAndChunkPDF, estimatePageNumber } from '@/lib/rag/ingest';
import { embedBatch, EMBED_CONFIG } from '@/lib/ai/embed';
import type { IngestRequest } from '@/lib/types/rag';

export const maxDuration = 300; // 5 min timeout for large PDFs

export async function POST(req: NextRequest) {
  // 1. Auth — faculty only
  const auth = await getAuthContext(req);
  if (!auth) return apiError('Unauthorized.', 401);
  if (auth.profile.role !== 'faculty') return apiError('Forbidden. Faculty access required.', 403);

  // 2. Parse request
  let body: IngestRequest;
  try {
    body = await req.json();
  } catch {
    return apiError('Invalid JSON body.', 400);
  }
  if (!body?.document_id || typeof body.document_id !== 'string') {
    return apiError('document_id is required.', 400);
  }

  const admin = createAdminClient();
  const documentId = body.document_id.trim();

  // 3. Load the document record
  const { data: doc, error: docError } = await admin
    .from('documents')
    .select('*, subjects(code, name, scheme)')
    .eq('id', documentId)
    .single();

  if (docError || !doc) {
    return apiError('Document not found.', 404);
  }

  // 4. Create an ingestion job
  const { data: job, error: jobError } = await admin
    .from('ingestion_jobs')
    .insert({
      document_id: documentId,
      triggered_by: auth.user.id,
      status: 'running',
      started_at: new Date().toISOString(),
    })
    .select()
    .single();

  if (jobError || !job) {
    return apiError('Failed to create ingestion job.', 500);
  }

  // 5. Mark document as processing
  await admin
    .from('documents')
    .update({ status: 'processing', error_message: null })
    .eq('id', documentId);

  try {
    // 6. Download the PDF from Supabase Storage
    const { data: fileData, error: storageError } = await admin.storage
      .from('study-materials')
      .download(doc.storage_path);

    if (storageError || !fileData) {
      throw new Error(`Storage download failed: ${storageError?.message ?? 'unknown'}`);
    }

    const arrayBuffer = await fileData.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // 7. Extract text and chunk
    const rawChunks = await extractAndChunkPDF(buffer, {
      moduleNumber: doc.module_number ?? undefined,
    });

    if (rawChunks.length === 0) {
      throw new Error('No text chunks extracted from PDF.');
    }

    // 8. Delete old chunks for this document (idempotent re-process)
    await admin.from('chunks').delete().eq('document_id', documentId);

    // 9. Generate embeddings for all chunks (RETRIEVAL_DOCUMENT task type, free-tier safe)
    const texts = rawChunks.map((c) => c.content);
    const embeddings = await embedBatch(texts, {
      delayMs: 200,
      onProgress: async (done, total) => {
        // Update job progress every 10 chunks so admin panel can show live status
        if (done % 10 === 0 || done === total) {
          await admin.from('ingestion_jobs').update({
            chunks_created: done,
          }).eq('id', job.id);
        }
      },
    });

    // 10. Build chunk rows with estimated page numbers
    const totalPages = rawChunks.length > 0
      ? (rawChunks[rawChunks.length - 1].page_number ?? rawChunks.length)
      : rawChunks.length;

    const chunkRows = rawChunks.map((chunk, i) => ({
      document_id: documentId,
      subject_id: doc.subject_id,
      content: chunk.content,
      content_tokens: Math.ceil(chunk.content.length / 4),
      page_number: chunk.page_number ?? estimatePageNumber(i, rawChunks.length, totalPages),
      module_number: chunk.module_number ?? null,
      chunk_index: chunk.chunk_index,
      subject_code: doc.subjects?.code ?? '',
      scheme: doc.subjects?.scheme ?? '2022',
      doc_type: doc.doc_type,
      embedding_model: process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-2',
      embedding_dim: parseInt(process.env.GEMINI_EMBEDDING_DIM || '768', 10),
      embedding: embeddings[i],
    }));

    // 11. Insert chunks in batches of 50
    const BATCH_SIZE = 50;
    for (let i = 0; i < chunkRows.length; i += BATCH_SIZE) {
      const batch = chunkRows.slice(i, i + BATCH_SIZE);
      const { error: insertError } = await admin.from('chunks').insert(batch);
      if (insertError) {
        throw new Error(`Chunk insert failed at batch ${i}: ${insertError.message}`);
      }
    }

    // 12. Mark document and job as done
    await admin.from('documents').update({
      status: 'done',
      total_chunks: chunkRows.length,
      processed_at: new Date().toISOString(),
      error_message: null,
    }).eq('id', documentId);

    await admin.from('ingestion_jobs').update({
      status: 'done',
      finished_at: new Date().toISOString(),
      chunks_created: chunkRows.length,
    }).eq('id', job.id);

    return apiSuccess({
      job_id: job.id,
      document_id: documentId,
      status: 'done',
      chunks_created: chunkRows.length,
    }, 200);

  } catch (err) {
    const message = err instanceof Error ? err.message : 'Ingestion failed.';
    console.error('[RAG ingest]', message);

    // Mark document and job as failed
    await admin.from('documents').update({
      status: 'failed',
      error_message: message,
    }).eq('id', documentId);

    await admin.from('ingestion_jobs').update({
      status: 'failed',
      finished_at: new Date().toISOString(),
      error_message: message,
    }).eq('id', job.id);

    return apiError(`Ingestion failed: ${message}`, 500);
  }
}
