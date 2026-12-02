// DELETE /api/community/posts/[id] — Authorized Faculty moderation removal
import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/errors';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireRole } from '@/lib/auth';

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
      .from('community_posts')
      .update({ is_hidden: true })
      .eq('id', id);

    if (error) throw new Error(error.message);
    return apiSuccess({ removed: true, id });
  } catch (err: any) {
    return apiError(err?.message || 'Failed to remove post.', 500);
  }
}
