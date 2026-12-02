// POST /api/community/posts/[id]/upvote — Toggle unique upvote (no self-vote farming)
import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/errors';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireRole } from '@/lib/auth';
import { awardPoints, REWARD_AMOUNTS } from '@/lib/points/engine';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const gate = await requireRole(req);
  if ('errorResponse' in gate) return gate.errorResponse;

  try {
    const { id: postId } = await params;
    const admin = createAdminClient();

    const { data: post } = await admin
      .from('community_posts')
      .select('id, author_id')
      .eq('id', postId)
      .single();

    if (!post) return apiError('Post not found.', 404);
    if (post.author_id === gate.auth.user.id) {
      return apiError('You cannot upvote your own post.', 400);
    }

    const { data: existing } = await admin
      .from('community_votes')
      .select('id')
      .eq('post_id', postId)
      .eq('user_id', gate.auth.user.id)
      .maybeSingle();

    let upvoted = false;
    if (existing) {
      await admin.from('community_votes').delete().eq('id', existing.id);
    } else {
      await admin.from('community_votes').insert({ post_id: postId, user_id: gate.auth.user.id });
      upvoted = true;
      await awardPoints(post.author_id, `COMM_UPVOTE:${postId}:${gate.auth.user.id}`, REWARD_AMOUNTS.RECEIVE_UPVOTE);
    }

    const { count } = await admin
      .from('community_votes')
      .select('id', { count: 'exact', head: true })
      .eq('post_id', postId);

    return apiSuccess({ id: postId, upvotes: count || 0, upvoted });
  } catch (err: any) {
    return apiError(err?.message || 'Failed to toggle vote.', 500);
  }
}
