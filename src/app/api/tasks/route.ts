// GET & POST /api/tasks — Student Study To-Do List persisted in Supabase
import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/errors';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireRole } from '@/lib/auth';

export async function GET(req: NextRequest) {
  const gate = await requireRole(req);
  if ('errorResponse' in gate) return gate.errorResponse;

  try {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from('tasks')
      .select('*')
      .eq('user_id', gate.auth.user.id)
      .order('completed', { ascending: true })
      .order('created_at', { ascending: false });

    if (error) throw new Error(error.message);
    return apiSuccess(data || []);
  } catch (err: any) {
    return apiError(err?.message || 'Failed to load tasks.', 500);
  }
}

export async function POST(req: NextRequest) {
  const gate = await requireRole(req);
  if ('errorResponse' in gate) return gate.errorResponse;

  try {
    const body = await req.json();
    const title = typeof body?.title === 'string' ? body.title.trim() : '';
    const subject_code = typeof body?.subject_code === 'string' ? body.subject_code.trim() || null : null;
    const due_date = typeof body?.due_date === 'string' && body.due_date ? body.due_date : null;

    if (!title || title.length < 2) {
      return apiError('Task title must be at least 2 characters.', 400);
    }

    const admin = createAdminClient();
    const { data, error } = await admin
      .from('tasks')
      .insert({
        user_id: gate.auth.user.id,
        title,
        subject_code,
        due_date,
        completed: false,
      })
      .select()
      .single();

    if (error) throw new Error(error.message);
    return apiSuccess(data, 201);
  } catch (err: any) {
    return apiError(err?.message || 'Failed to create task.', 500);
  }
}
