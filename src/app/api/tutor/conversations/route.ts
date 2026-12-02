// GET /api/tutor/conversations — List saved AI Tutor conversations for authenticated student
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
      .from('ai_conversations')
      .select('id, mode, branch, semester, subject_code, title, updated_at, created_at')
      .eq('user_id', gate.auth.user.id)
      .order('updated_at', { ascending: false })
      .limit(30);

    if (error) throw new Error(error.message);
    return apiSuccess(data || []);
  } catch (err: any) {
    return apiError(err?.message || 'Failed to fetch AI conversation history.', 500);
  }
}
