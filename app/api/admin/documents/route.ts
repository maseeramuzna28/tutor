// GET /api/admin/documents — List all documents with status (faculty only)
// DELETE /api/admin/documents?id=<uuid> — Delete a document and its chunks

import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/errors';
import { getAuthContext } from '@/lib/auth';
import { createAdminClient } from '@/lib/supabase/admin';

export async function GET(req: NextRequest) {
  const auth = await getAuthContext(req);
  if (!auth) return apiError('Unauthorized.', 401);
  if (auth.profile.role !== 'faculty') return apiError('Forbidden.', 403);

  const admin = createAdminClient();

  const { data, error } = await admin
    .from('documents')
    .select(`
      *,
      subjects (id, code, name, short_name, semester),
      ingestion_jobs (
        id, status, attempt_number, chunks_created,
        started_at, finished_at, error_message, created_at
      )
    `)
    .order('created_at', { ascending: false });

  if (error) {
    return apiError(`Failed to fetch documents: ${error.message}`, 500);
  }

  // Attach only the latest job per document
  const docs = (data || []).map((doc: any) => {
    const jobs = (doc.ingestion_jobs || []).sort(
      (a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
    return { ...doc, latest_job: jobs[0] ?? null, ingestion_jobs: undefined };
  });

  return apiSuccess({ documents: docs, total: docs.length }, 200);
}

export async function DELETE(req: NextRequest) {
  const auth = await getAuthContext(req);
  if (!auth) return apiError('Unauthorized.', 401);
  if (auth.profile.role !== 'faculty') return apiError('Forbidden.', 403);

  const { searchParams } = new URL(req.url);
  const docId = searchParams.get('id');
  if (!docId) return apiError('id query parameter is required.', 400);

  const admin = createAdminClient();

  // Load document to get storage path
  const { data: doc, error: fetchError } = await admin
    .from('documents')
    .select('id, storage_path')
    .eq('id', docId)
    .single();

  if (fetchError || !doc) return apiError('Document not found.', 404);

  // Delete chunks (cascade also handles this, but explicit is safer)
  await admin.from('chunks').delete().eq('document_id', docId);

  // Delete from storage
  await admin.storage.from('study-materials').remove([doc.storage_path]);

  // Delete document record (cascade deletes ingestion_jobs)
  const { error: deleteError } = await admin.from('documents').delete().eq('id', docId);
  if (deleteError) return apiError(`Delete failed: ${deleteError.message}`, 500);

  return apiSuccess({ deleted: true, document_id: docId }, 200);
}
