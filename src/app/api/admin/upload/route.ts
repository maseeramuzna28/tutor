// POST /api/admin/upload — Upload a PDF to Supabase Storage + create document record
// Faculty only. Returns document_id for subsequent ingest call.

import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/errors';
import { getAuthContext } from '@/lib/auth';
import { createAdminClient } from '@/lib/supabase/admin';

const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50 MB

export async function POST(req: NextRequest) {
  // 1. Auth — faculty only
  const auth = await getAuthContext(req);
  if (!auth) return apiError('Unauthorized.', 401);
  if (auth.profile.role !== 'faculty') return apiError('Forbidden. Faculty access required.', 403);

  // 2. Parse multipart form
  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return apiError('Invalid multipart form data.', 400);
  }

  const file = formData.get('file') as File | null;
  const subjectCode = (formData.get('subject_code') as string | null)?.trim().toUpperCase();
  const docType = (formData.get('doc_type') as string | null)?.trim();
  const moduleNumberRaw = formData.get('module_number') as string | null;

  // 3. Validate inputs
  if (!file) return apiError('file is required.', 400);
  if (!subjectCode) return apiError('subject_code is required.', 400);
  if (!docType || !['syllabus', 'notes', 'model_qp', 'pyq', 'other'].includes(docType)) {
    return apiError("doc_type must be one of: syllabus, notes, model_qp, pyq, other.", 400);
  }
  if (!file.name.toLowerCase().endsWith('.pdf')) {
    return apiError('Only PDF files are accepted.', 400);
  }
  if (file.size > MAX_FILE_SIZE) {
    return apiError(`File too large. Maximum size is ${MAX_FILE_SIZE / 1024 / 1024} MB.`, 413);
  }

  const moduleNumber = moduleNumberRaw ? parseInt(moduleNumberRaw, 10) : null;
  if (moduleNumber !== null && (isNaN(moduleNumber) || moduleNumber < 1 || moduleNumber > 5)) {
    return apiError('module_number must be between 1 and 5.', 400);
  }

  const admin = createAdminClient();

  // 4. Look up subject_id by code
  const { data: subject, error: subjectError } = await admin
    .from('subjects')
    .select('id, code, scheme')
    .eq('code', subjectCode)
    .eq('scheme', '2022')
    .single();

  if (subjectError || !subject) {
    return apiError(`Subject code '${subjectCode}' not found in VTU 2022 scheme. Valid codes: BMATS101, BMATS201, BCS301, BCS405A, BCS304, BCS502, BCS503.`, 404);
  }

  // 5. Build a unique storage path
  const timestamp = Date.now();
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storagePath = `${subjectCode}/${docType}/m${moduleNumber ?? 'all'}_${timestamp}_${safeName}`;

  // 6. Upload to Supabase Storage (private bucket: study-materials)
  const bytes = await file.arrayBuffer();
  const { error: uploadError } = await admin.storage
    .from('study-materials')
    .upload(storagePath, bytes, {
      contentType: 'application/pdf',
      upsert: false,
    });

  if (uploadError) {
    return apiError(`Storage upload failed: ${uploadError.message}`, 500);
  }

  // 7. Create document record
  const { data: docRecord, error: docError } = await admin
    .from('documents')
    .insert({
      subject_id: subject.id,
      storage_path: storagePath,
      original_name: file.name,
      file_size_bytes: file.size,
      doc_type: docType,
      module_number: moduleNumber,
      scheme: '2022',
      uploaded_by: auth.user.id,
      status: 'pending',
    })
    .select()
    .single();

  if (docError || !docRecord) {
    // Rollback storage upload
    await admin.storage.from('study-materials').remove([storagePath]);
    return apiError(`Failed to create document record: ${docError?.message}`, 500);
  }

  return apiSuccess({
    document_id: docRecord.id,
    subject_code: subjectCode,
    storage_path: storagePath,
    status: 'pending',
    message: 'Upload successful. Call POST /api/rag/ingest with this document_id to process.',
  }, 201);
}
