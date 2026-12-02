// GET /api/dashboard/faculty — Real Faculty Dashboard aggregated from Supabase
import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/errors';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireRole } from '@/lib/auth';

export async function GET(req: NextRequest) {
  const gate = await requireRole(req, 'faculty');
  if ('errorResponse' in gate) return gate.errorResponse;

  try {
    const admin = createAdminClient();
    const userId = gate.auth.user.id;

    const [
      { data: subjects },
      { data: topics },
      { data: votes },
      { data: impQuestions },
      { data: announcements },
      { data: notifs },
    ] = await Promise.all([
      admin.from('subjects').select('code, name, short_name, semester').order('semester', { ascending: true }),
      admin.from('confusion_topics').select('*').order('created_at', { ascending: false }),
      admin.from('confusion_votes').select('topic_id, vote'),
      admin
        .from('faculty_important_questions')
        .select('id, subject_code, module_number, question_text, is_published, created_at')
        .order('created_at', { ascending: false })
        .limit(10),
      admin
        .from('curriculum_posts')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(5),
      admin
        .from('notifications')
        .select('*')
        .or(`user_id.eq.${userId},and(user_id.is.null,target_role.in.(faculty,all))`)
        .order('created_at', { ascending: false })
        .limit(8),
    ]);

    const votesByTopic = new Map<string, { understood: number; need_explanation: number }>();
    for (const v of votes || []) {
      const entry = votesByTopic.get(v.topic_id) || { understood: 0, need_explanation: 0 };
      if (v.vote === 'understood') entry.understood += 1;
      else entry.need_explanation += 1;
      votesByTopic.set(v.topic_id, entry);
    }

    const topicStats = (topics || []).map((t: any) => {
      const counts = votesByTopic.get(t.id) || { understood: 0, need_explanation: 0 };
      const total = counts.understood + counts.need_explanation;
      return {
        ...t,
        totalVotes: total,
        understoodCount: counts.understood,
        needExplanationCount: counts.need_explanation,
        understoodPct: total > 0 ? Math.round((counts.understood / total) * 100) : 0,
        confusionPct: total > 0 ? Math.round((counts.need_explanation / total) * 100) : 0,
      };
    });

    const mostConfusing = [...topicStats]
      .filter((t) => t.totalVotes > 0)
      .sort((a, b) => b.confusionPct - a.confusionPct)
      .slice(0, 6);

    return apiSuccess({
      user: {
        ...gate.auth.profile,
        email: gate.auth.user.email,
      },
      subjects: subjects || [],
      topicStats,
      mostConfusing,
      importantQuestions: impQuestions || [],
      announcements: announcements || [],
      notifications: notifs || [],
      unreadCount: (notifs || []).length,
    });
  } catch (err: any) {
    return apiError(err?.message || 'Failed to load faculty dashboard.', 500);
  }
}
