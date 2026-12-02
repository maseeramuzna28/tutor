// GET, POST, DELETE /api/tutor/pdfs — Per-user PDF upload, hash dedup, background RAG indexing & vector deletion
import crypto from 'node:crypto';
import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/errors';
import { requireRole } from '@/lib/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { embedBatch } from '@/lib/ai/embed';
import { chunkExtractedPages, extractPdfPagesWithOcr } from '@/lib/rag/userPdfRag';

export const maxDuration = 300;
const MAX_PDF_BYTES = 50 * 1024 * 1024; // 50 MB

export async function GET(req: NextRequest) {
  const gate = await requireRole(req);
  if ('errorResponse' in gate) return gate.errorResponse;

  try {
    const admin = createAdminClient();
    const subjectCode = new URL(req.url).searchParams.get('subject_code')?.trim().toUpperCase();

    const { data, error } = await admin
      .from('documents')
      .select('id, original_name, file_size_bytes, total_pages, total_chunks, status, error_message, created_at, processed_at, subjects(code, short_name)')
      .eq('uploaded_by', gate.auth.user.id)
      .eq('scheme', 'user_pdf')
      .order('created_at', { ascending: false })
      .limit(25);

    if (error) throw new Error(error.message);
    const mapped = (data || []).map((d: any) => ({
      id: d.id,
      original_name: d.original_name,
      file_size_bytes: d.file_size_bytes,
      total_pages: d.total_pages,
      total_chunks: d.total_chunks,
      status: d.status,
      error_message: d.error_message,
      created_at: d.created_at,
      processed_at: d.processed_at,
      subject_code: d.subjects?.code || 'BCS503',
      subject_short: d.subjects?.short_name || 'TOC',
    }));

    const filtered = subjectCode ? mapped.filter((d: any) => d.subject_code === subjectCode) : mapped;
    return apiSuccess(filtered);
  } catch (err: any) {
    return apiError(err?.message || 'Failed to load uploaded PDFs.', 500);
  }
}

export async function POST(req: NextRequest) {
  const gate = await requireRole(req);
  if ('errorResponse' in gate) return gate.errorResponse;

  const userId = gate.auth.user.id;
  const admin = createAdminClient();

  try {
    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const requestedSubjectCode = (formData.get('subject_code') as string | null)?.trim().toUpperCase() || 'BCS503';
    if (!file) {
      return apiError('Please select a PDF file to upload.', 400);
    }

    const isPdf =
      file.name.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf';
    if (!isPdf) {
      return apiError('Only PDF (.pdf) files are accepted here.', 400);
    }
    if (file.size === 0 || file.size > MAX_PDF_BYTES) {
      return apiError('PDF size must be between 1 byte and 50 MB.', 413);
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const sha256 = crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 24);
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');

    // Resolve the selected subject_id FK for strict subject isolation
    let { data: targetSubj } = await admin
      .from('subjects')
      .select('id, code, short_name')
      .eq('code', requestedSubjectCode)
      .maybeSingle();

    if (!targetSubj?.id) {
      const { data: fallbackSubj } = await admin
        .from('subjects')
        .select('id, code, short_name')
        .limit(1)
        .single();
      targetSubj = fallbackSubj;
    }

    if (!targetSubj?.id) {
      return apiError('No subject anchor found in database.', 500);
    }

    const hashPrefix = `user_pdfs/${userId}/${targetSubj.code}_${sha256}_`;

    // Hash deduplication: do not re-index identical PDF for this user & subject
    const { data: existing } = await admin
      .from('documents')
      .select('id, original_name, file_size_bytes, total_pages, total_chunks, status, created_at')
      .eq('uploaded_by', userId)
      .eq('subject_id', targetSubj.id)
      .eq('scheme', 'user_pdf')
      .ilike('storage_path', `${hashPrefix}%`)
      .eq('status', 'done')
      .maybeSingle();

    if (existing) {
      return apiSuccess({
        duplicate: true,
        document: { ...existing, subject_code: targetSubj.code, subject_short: targetSubj.short_name },
      }, 200);
    }

    const storagePath = `${hashPrefix}${Date.now()}_${safeName}`;
    const { error: upErr } = await admin.storage
      .from('study-materials')
      .upload(storagePath, buffer, { contentType: 'application/pdf', upsert: false });

    if (upErr) {
      return apiError(`Storage upload failed: ${upErr.message}`, 500);
    }

    const { data: docRecord, error: docErr } = await admin
      .from('documents')
      .insert({
        subject_id: targetSubj.id,
        storage_path: storagePath,
        original_name: file.name,
        file_size_bytes: file.size,
        doc_type: 'other',
        scheme: 'user_pdf',
        uploaded_by: userId,
        status: 'processing',
      })
      .select('id, original_name, file_size_bytes, total_pages, total_chunks, status, created_at')
      .single();

    if (docErr || !docRecord) {
      await admin.storage.from('study-materials').remove([storagePath]);
      return apiError(`Failed to register PDF: ${docErr?.message}`, 500);
    }

    // Index in background for large PDFs or immediately if quick; we update status cleanly
    const runIndexing = async () => {
      try {
        const { pages, totalPages } = await extractPdfPagesWithOcr(buffer, file.name);
        const chunks = chunkExtractedPages(pages);

        if (chunks.length === 0) {
          throw new Error('No readable text could be extracted from this PDF.');
        }

        const embeddings = await embedBatch(
          chunks.map((c) => c.content),
          { delayMs: 120 }
        );

        const chunkRows = chunks.map((c, idx) => ({
          document_id: docRecord.id,
          subject_id: targetSubj.id,
          content: c.content,
          content_tokens: c.content_tokens,
          page_number: c.page_number,
          module_number: null,
          chunk_index: c.chunk_index,
          subject_code: targetSubj.code,
          scheme: 'user_pdf',
          doc_type: 'other',
          embedding_model: process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-2',
          embedding_dim: parseInt(process.env.GEMINI_EMBEDDING_DIM || '768', 10),
          embedding: embeddings[idx],
        }));

        for (let i = 0; i < chunkRows.length; i += 50) {
          const { error: insErr } = await admin.from('chunks').insert(chunkRows.slice(i, i + 50));
          if (insErr) throw new Error(insErr.message);
        }

        await admin
          .from('documents')
          .update({
            status: 'done',
            total_pages: totalPages,
            total_chunks: chunkRows.length,
            processed_at: new Date().toISOString(),
            error_message: null,
          })
          .eq('id', docRecord.id);
      } catch (err: any) {
        await admin
          .from('documents')
          .update({
            status: 'failed',
            error_message: err?.message || 'PDF indexing failed.',
          })
          .eq('id', docRecord.id);
      }
    };

    // For PDFs <= 3MB, await indexing immediately so small PDFs are ready in 1 step; larger PDFs index in background
    if (file.size <= 3 * 1024 * 1024) {
      await runIndexing();
      const { data: updated } = await admin
        .from('documents')
        .select('id, original_name, file_size_bytes, total_pages, total_chunks, status, error_message, created_at')
        .eq('id', docRecord.id)
        .single();
      return apiSuccess({ duplicate: false, document: updated || docRecord }, 201);
    }

    // Large PDF: kick off background indexing & return 202 so UI stays responsive and polls status
    void runIndexing();
    return apiSuccess({ duplicate: false, background: true, document: docRecord }, 202);
  } catch (err: any) {
    return apiError(err?.message || 'Failed to upload PDF.', 500);
  }
}

export async function DELETE(req: NextRequest) {
  const gate = await requireRole(req);
  if ('errorResponse' in gate) return gate.errorResponse;

  const docId = new URL(req.url).searchParams.get('id');
  if (!docId) return apiError('id query parameter is required.', 400);

  const admin = createAdminClient();
  const { data: doc } = await admin
    .from('documents')
    .select('id, storage_path, uploaded_by')
    .eq('id', docId)
    .eq('uploaded_by', gate.auth.user.id)
    .eq('scheme', 'user_pdf')
    .maybeSingle();

  if (!doc) {
    return apiError('PDF not found or access denied.', 404);
  }

  // Delete vectors + storage object + document row
  await admin.from('chunks').delete().eq('document_id', docId);
  await admin.storage.from('study-materials').remove([doc.storage_path]);
  await admin.from('documents').delete().eq('id', docId).eq('uploaded_by', gate.auth.user.id);

  return apiSuccess({ deleted: true, id: docId });
}
