// PATCH & DELETE /api/tasks/[id] — Edit, toggle complete, or delete a student task
import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/errors';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireRole } from '@/lib/auth';

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const gate = await requireRole(req);
  if ('errorResponse' in gate) return gate.errorResponse;

  try {
    const { id } = await params;
    const body = await req.json();
    const updates: Record<string, any> = { updated_at: new Date().toISOString() };

    if (typeof body?.title === 'string') {
      const trimmed = body.title.trim();
      if (trimmed.length < 2) return apiError('Task title must be at least 2 characters.', 400);
      updates.title = trimmed;
    }
    if (typeof body?.completed === 'boolean') {
      updates.completed = body.completed;
    }
    if (body?.subject_code !== undefined) {
      updates.subject_code = body.subject_code || null;
    }
    if (body?.due_date !== undefined) {
      updates.due_date = body.due_date || null;
    }

    const admin = createAdminClient();
    const { data, error } = await admin
      .from('tasks')
      .update(updates)
      .eq('id', id)
      .eq('user_id', gate.auth.user.id)
      .select()
      .single();

    if (error) throw new Error(error.message);
    return apiSuccess(data);
  } catch (err: any) {
    return apiError(err?.message || 'Failed to update task.', 500);
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const gate = await requireRole(req);
  if ('errorResponse' in gate) return gate.errorResponse;

  try {
    const { id } = await params;
    const admin = createAdminClient();
    const { error } = await admin
      .from('tasks')
      .delete()
      .eq('id', id)
      .eq('user_id', gate.auth.user.id);

    if (error) throw new Error(error.message);
    return apiSuccess({ deleted: true, id });
  } catch (err: any) {
    return apiError(err?.message || 'Failed to delete task.', 500);
  }
}
