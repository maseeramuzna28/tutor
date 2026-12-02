// DELETE /api/notebook/[id] — Delete a private saved note
import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/errors';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireRole } from '@/lib/auth';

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
      .from('notebook_entries')
      .delete()
      .eq('id', id)
      .eq('user_id', gate.auth.user.id);

    if (error) throw new Error(error.message);
    return apiSuccess({ deleted: true, id });
  } catch (err: any) {
    return apiError(err?.message || 'Failed to delete notebook entry.', 500);
  }
}
