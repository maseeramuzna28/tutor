// GET & DELETE /api/tutor/conversations/[id] — Reopen or delete a saved AI conversation
import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/errors';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireRole } from '@/lib/auth';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const gate = await requireRole(req);
  if ('errorResponse' in gate) return gate.errorResponse;

  try {
    const { id } = await params;
    const admin = createAdminClient();
    const { data, error } = await admin
      .from('ai_conversations')
      .select('*')
      .eq('id', id)
      .eq('user_id', gate.auth.user.id)
      .single();

    if (error || !data) return apiError('Conversation not found.', 404);
    return apiSuccess(data);
  } catch (err: any) {
    return apiError(err?.message || 'Failed to load conversation.', 500);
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
      .from('ai_conversations')
      .delete()
      .eq('id', id)
      .eq('user_id', gate.auth.user.id);

    if (error) throw new Error(error.message);
    return apiSuccess({ deleted: true, id });
  } catch (err: any) {
    return apiError(err?.message || 'Failed to delete conversation.', 500);
  }
}
