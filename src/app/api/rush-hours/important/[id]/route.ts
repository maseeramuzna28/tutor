// PATCH & DELETE /api/rush-hours/important/[id] — Faculty update/delete important question
import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/errors';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireRole } from '@/lib/auth';

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const gate = await requireRole(req, 'faculty');
  if ('errorResponse' in gate) return gate.errorResponse;

  try {
    const { id } = await params;
    const body = await req.json();
    const updates: Record<string, any> = { updated_at: new Date().toISOString() };

    if (typeof body?.question_text === 'string' && body.question_text.trim().length >= 10) {
      updates.question_text = body.question_text.trim();
    }
    if (body?.explanation !== undefined) updates.explanation = body.explanation;
    if (body?.reference_url !== undefined) updates.reference_url = body.reference_url;
    if (typeof body?.is_published === 'boolean') updates.is_published = body.is_published;
    if (body?.module_number) updates.module_number = Number(body.module_number);

    const admin = createAdminClient();
    const { data, error } = await admin
      .from('faculty_important_questions')
      .update(updates)
      .eq('id', id)
      .select()
      .single();

    if (error) throw new Error(error.message);
    return apiSuccess(data);
  } catch (err: any) {
    return apiError(err?.message || 'Failed to update important question.', 500);
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const gate = await requireRole(req, 'faculty');
  if ('errorResponse' in gate) return gate.errorResponse;

  try {
    const { id } = await params;
    const admin = createAdminClient();
    const { error } = await admin
      .from('faculty_important_questions')
      .delete()
      .eq('id', id);

    if (error) throw new Error(error.message);
    return apiSuccess({ deleted: true, id });
  } catch (err: any) {
    return apiError(err?.message || 'Failed to delete important question.', 500);
  }
}
