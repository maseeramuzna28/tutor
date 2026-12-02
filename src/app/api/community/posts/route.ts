// GET & POST /api/community/posts — Strictly Anonymous Community backed by safe views
import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/errors';
import { createAdminClient } from '@/lib/supabase/admin';
import { getAuthContext, requireRole } from '@/lib/auth';
import { containsProfanity } from '@/lib/moderation/profanity';
import { awardPoints, REWARD_AMOUNTS } from '@/lib/points/engine';

export async function GET(req: NextRequest) {
  try {
    const auth = await getAuthContext(req);
    const { searchParams } = new URL(req.url);
    const tag = searchParams.get('tag') || '';
    const subject = searchParams.get('subject') || '';

    const admin = createAdminClient();
    let postsQuery = admin
      .from('safe_community_posts')
      .select('id, author_role, anonymous_label, tag, subject_code, title, body, is_announcement, created_at')
      .order('created_at', { ascending: false })
      .limit(50);

    if (tag && tag !== 'All') {
      postsQuery = postsQuery.eq('tag', tag);
    }
    if (subject) {
      postsQuery = postsQuery.eq('subject_code', subject);
    }

    const { data: posts, error } = await postsQuery;
    if (error) throw new Error(error.message);

    const postIds = (posts || []).map((p: any) => p.id);
    let repliesByPost = new Map<string, any[]>();
    let voteCountByPost = new Map<string, number>();
    let myVotes = new Set<string>();

    if (postIds.length > 0) {
      const [{ data: replies }, { data: votes }] = await Promise.all([
        admin
          .from('safe_community_replies')
          .select('id, post_id, author_role, anonymous_label, body, created_at')
          .in('post_id', postIds)
          .order('created_at', { ascending: true }),
        admin
          .from('community_votes')
          .select('post_id, user_id')
          .in('post_id', postIds),
      ]);

      for (const r of replies || []) {
        const list = repliesByPost.get(r.post_id) || [];
        list.push({
          id: r.id,
          author: r.anonymous_label,
          authorRole: r.author_role,
          body: r.body,
          createdAt: r.created_at,
        });
        repliesByPost.set(r.post_id, list);
      }

      for (const v of votes || []) {
        voteCountByPost.set(v.post_id, (voteCountByPost.get(v.post_id) || 0) + 1);
        if (auth?.user?.id && v.user_id === auth.user.id) {
          myVotes.add(v.post_id);
        }
      }
    }

    // Strictly return zero author PII / IDs
    const formatted = (posts || []).map((p: any) => ({
      id: p.id,
      author: p.anonymous_label,
      authorRole: p.author_role,
      anonymous: true,
      tag: p.tag,
      subject_code: p.subject_code,
      title: p.title,
      body: p.body,
      is_announcement: Boolean(p.is_announcement),
      createdAt: p.created_at,
      upvotes: voteCountByPost.get(p.id) || 0,
      upvoted: myVotes.has(p.id),
      replies: repliesByPost.get(p.id) || [],
    }));

    return apiSuccess(formatted);
  } catch (err: any) {
    return apiError(err?.message || 'Failed to load community posts.', 500);
  }
}

export async function POST(req: NextRequest) {
  const gate = await requireRole(req);
  if ('errorResponse' in gate) return gate.errorResponse;

  try {
    const body = await req.json();
    const postBody = typeof body?.body === 'string' ? body.body.trim() : '';
    const title = typeof body?.title === 'string' ? body.title.trim() || null : null;
    const tag = typeof body?.tag === 'string' ? body.tag.trim() : 'Question';
    const subject_code = typeof body?.subject_code === 'string' ? body.subject_code.trim() || null : null;

    if (postBody.length < 8) {
      return apiError('Post content must be at least 8 characters.', 400);
    }
    if (containsProfanity(postBody) || (title && containsProfanity(title))) {
      return apiError('Post blocked by moderation filter. Keep discussions academic and respectful.', 400);
    }

    const role = gate.auth.profile.role === 'faculty' ? 'faculty' : 'student';
    const is_announcement = role === 'faculty' && (tag === 'Announcement' || body?.is_announcement === true);
    const shortTag = gate.auth.user.id.replace(/-/g, '').slice(0, 4).toUpperCase();
    const anonymous_label =
      gate.auth.profile.anonymous_alias ||
      (role === 'faculty' ? `Faculty #${shortTag}` : `Student #${shortTag}`);

    const admin = createAdminClient();
    const { data: created, error } = await admin
      .from('community_posts')
      .insert({
        author_id: gate.auth.user.id,
        author_role: role,
        anonymous_label,
        tag,
        subject_code,
        title,
        body: postBody,
        is_announcement,
      })
      .select('id, author_role, anonymous_label, tag, subject_code, title, body, is_announcement, created_at')
      .single();

    if (error) throw new Error(error.message);

    if (role === 'student') {
      await awardPoints(gate.auth.user.id, `COMM_POST:${created.id}`, REWARD_AMOUNTS.PUBLISH_ANONYMOUS);
    }
    if (is_announcement) {
      await admin.from('notifications').insert({
        user_id: null,
        target_role: 'student',
        type: 'announcement',
        title: title || 'New Faculty Community Announcement',
        message: postBody.slice(0, 140),
        link: '/app/community',
        source_key: `COMM_ANN:${created.id}`,
      });
    }

    return apiSuccess(
      {
        id: created.id,
        author: created.anonymous_label,
        authorRole: created.author_role,
        anonymous: true,
        tag: created.tag,
        subject_code: created.subject_code,
        title: created.title,
        body: created.body,
        is_announcement: created.is_announcement,
        createdAt: created.created_at,
        upvotes: 0,
        upvoted: false,
        replies: [],
      },
      201
    );
  } catch (err: any) {
    return apiError(err?.message || 'Failed to create post.', 500);
  }
}
