// GET /api/outcomes/[courseId] — Real subject outcome attainment derived from Confusion Map & Mock Test Attempts
import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/errors';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireRole } from '@/lib/auth';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ courseId: string }> }
) {
  const gate = await requireRole(req);
  if ('errorResponse' in gate) return gate.errorResponse;

  try {
    const { courseId } = await params;
    const code = decodeURIComponent(courseId).trim().toUpperCase();
    const admin = createAdminClient();

    const [{ data: subject }, { data: confusionRows }, { data: testRows }] =
      await Promise.all([
        admin
          .from('subjects')
          .select('id, code, name, semester')
          .ilike('code', code)
          .maybeSingle(),
        admin
          .from('confusion_topics')
          .select('id, topic_name, subject_code, module_number, is_completed')
          .ilike('subject_code', code),
        admin
          .from('test_attempts')
          .select('subject_code, module_number, percentage, created_at')
          .ilike('subject_code', code),
      ]);

    const topicIds = (confusionRows || []).map((t: any) => t.id);
    const { data: voteRows } = topicIds.length > 0
      ? await admin
          .from('confusion_votes')
          .select('topic_id, vote')
          .in('topic_id', topicIds)
      : { data: [] as any[] };

    const votesByTopic = new Map<string, { understood: number; confused: number }>();
    for (const v of voteRows || []) {
      const cur = votesByTopic.get(v.topic_id) || { understood: 0, confused: 0 };
      if (v.vote === 'understood') cur.understood += 1;
      else if (v.vote === 'need_explanation') cur.confused += 1;
      votesByTopic.set(v.topic_id, cur);
    }

    const outcomes: Array<{
      code: string;
      text: string;
      target: number;
      attainment: number;
    }> = [];

    for (let mod = 1; mod <= 5; mod++) {
      const modTopics = (confusionRows || []).filter((t: any) => t.module_number === mod);
      let understood = 0;
      let confused = 0;
      for (const t of modTopics) {
        const stats = votesByTopic.get(t.id);
        if (stats) {
          understood += stats.understood;
          confused += stats.confused;
        }
      }
      const completedCount = modTopics.filter((t: any) => t.is_completed).length;
      const totalVotes = understood + confused;

      const testMatches = (testRows || []).filter(
        (r: any) => r.module_number === mod || (r.module_number == null && mod === 1)
      );
      const testAvg =
        testMatches.length > 0
          ? Math.round(
              testMatches.reduce((acc: number, r: any) => acc + Number(r.percentage || 0), 0) /
                testMatches.length
            )
          : null;

      let attainment = 0;
      if (totalVotes > 0 && testAvg !== null) {
        attainment = Math.round(((understood / totalVotes) * 100 + testAvg) / 2);
      } else if (totalVotes > 0) {
        attainment = Math.round((understood / totalVotes) * 100);
      } else if (testAvg !== null) {
        attainment = testAvg;
      }

      const topicNames = modTopics.map((t: any) => t.topic_name).slice(0, 3).join(', ');
      const evidenceParts: string[] = [];
      if (modTopics.length > 0) {
        evidenceParts.push(
          `${modTopics.length} topic(s) (${completedCount} completed), ${understood} understood / ${confused} need explanation`
        );
      }
      if (testMatches.length > 0) {
        evidenceParts.push(`${testMatches.length} mock test attempt(s), avg ${testAvg}%`);
      }

      outcomes.push({
        code: `M${mod}`,
        text: `${subject?.name || code} — Module ${mod}${topicNames ? `: ${topicNames}` : ''}${
          evidenceParts.length > 0
            ? ` [${evidenceParts.join('; ')}]`
            : ' [No student votes or test attempts recorded yet]'
        }`,
        target: 60,
        attainment,
      });
    }

    return apiSuccess(outcomes);
  } catch (err: any) {
    return apiError(err?.message || 'Failed to compute course outcomes.', 500);
  }
}
