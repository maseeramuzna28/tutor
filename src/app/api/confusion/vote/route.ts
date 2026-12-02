// POST /api/confusion/vote — Student understanding feedback ("understood" | "need_explanation")
import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/errors';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireRole } from '@/lib/auth';

export async function POST(req: NextRequest) {
  const gate = await requireRole(req, 'student');
  if ('errorResponse' in gate) return gate.errorResponse;

  try {
    const body = await req.json();
    const topic_id = typeof body?.topic_id === 'string' ? body.topic_id : '';
    const vote = body?.vote === 'need_explanation' ? 'need_explanation' : body?.vote === 'understood' ? 'understood' : null;

    if (!topic_id || !vote) {
      return apiError('topic_id and vote ("understood" or "need_explanation") are required.', 400);
    }

    const admin = createAdminClient();
    const { error } = await admin
      .from('confusion_votes')
      .upsert(
        {
          topic_id,
          user_id: gate.auth.user.id,
          vote,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'topic_id,user_id' }
      );

    if (error) throw new Error(error.message);

    // Return updated anonymous aggregate stats only
    const { data: allVotes } = await admin
      .from('confusion_votes')
      .select('vote')
      .eq('topic_id', topic_id);

    const understoodCount = (allVotes || []).filter((v: any) => v.vote === 'understood').length;
    const needExplanationCount = (allVotes || []).filter((v: any) => v.vote === 'need_explanation').length;
    const totalResponses = understoodCount + needExplanationCount;

    return apiSuccess({
      topic_id,
      myVote: vote,
      totalResponses,
      understoodCount,
      needExplanationCount,
      understoodPct: totalResponses > 0 ? Math.round((understoodCount / totalResponses) * 100) : 0,
      confusionPct: totalResponses > 0 ? Math.round((needExplanationCount / totalResponses) * 100) : 0,
    });
  } catch (err: any) {
    return apiError(err?.message || 'Failed to record understanding feedback.', 500);
  }
}
