// POST /api/community/posts/[id]/replies — Anonymous reply + points + author notification
import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/errors';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireRole } from '@/lib/auth';
import { containsProfanity } from '@/lib/moderation/profanity';
import { awardPoints, REWARD_AMOUNTS } from '@/lib/points/engine';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const gate = await requireRole(req);
  if ('errorResponse' in gate) return gate.errorResponse;

  try {
    const { id: postId } = await params;
    const body = await req.json();
    const replyBody = typeof body?.body === 'string' ? body.body.trim() : '';

    if (replyBody.length < 2) {
      return apiError('Reply must be at least 2 characters.', 400);
    }
    if (containsProfanity(replyBody)) {
      return apiError('Reply blocked by moderation filter.', 400);
    }

    const admin = createAdminClient();
    const { data: post } = await admin
      .from('community_posts')
      .select('id, author_id, author_role, body')
      .eq('id', postId)
      .single();

    if (!post) {
      return apiError('Post not found.', 404);
    }

    const role = gate.auth.profile.role === 'faculty' ? 'faculty' : 'student';
    const shortTag = gate.auth.user.id.replace(/-/g, '').slice(0, 4).toUpperCase();
    const anonymous_label =
      gate.auth.profile.anonymous_alias ||
      (role === 'faculty' ? `Faculty #${shortTag}` : `Student #${shortTag}`);

    const { data: reply, error } = await admin
      .from('community_replies')
      .insert({
        post_id: postId,
        author_id: gate.auth.user.id,
        author_role: role,
        anonymous_label,
        body: replyBody,
      })
      .select('id, post_id, author_role, anonymous_label, body, created_at')
      .single();

    if (error) throw new Error(error.message);

    // Award points if student answered another peer's post (not self-reply farming)
    if (post.author_id !== gate.auth.user.id) {
      await awardPoints(gate.auth.user.id, `COMM_REPLY:${postId}`, REWARD_AMOUNTS.ANSWER_QUESTION);

      // Notify post author without leaking replier identity
      await admin
        .from('notifications')
        .upsert(
          {
            user_id: post.author_id,
            target_role: post.author_role,
            type: 'community_reply',
            title: 'New Anonymous Reply',
            message: `${anonymous_label} replied to your post: "${replyBody.slice(0, 100)}"`,
            link: '/app/community',
            source_key: `REPLY:${reply.id}`,
          },
          { onConflict: 'user_id,source_key', ignoreDuplicates: true }
        );
    }

    return apiSuccess(
      {
        id: reply.id,
        author: reply.anonymous_label,
        authorRole: reply.author_role,
        body: reply.body,
        createdAt: reply.created_at,
      },
      201
    );
  } catch (err: any) {
    return apiError(err?.message || 'Failed to add reply.', 500);
  }
}
