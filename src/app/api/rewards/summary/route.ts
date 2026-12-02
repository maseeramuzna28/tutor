// GET /api/rewards/summary — Real user points, transaction history, and computed badges
import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/errors';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireRole } from '@/lib/auth';

export async function GET(req: NextRequest) {
  const gate = await requireRole(req);
  if ('errorResponse' in gate) return gate.errorResponse;

  try {
    const admin = createAdminClient();
    const userId = gate.auth.user.id;

    const [{ data: logs }, { data: attempts }] = await Promise.all([
      admin
        .from('points_log')
        .select('id, action, points, created_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(20),
      admin
        .from('test_attempts')
        .select('id, percentage')
        .eq('user_id', userId),
    ]);

    const actions = (logs || []).map((l: any) => String(l.action || ''));
    const points = Number(gate.auth.profile.points) || 0;
    const streak = Number(gate.auth.profile.streak) || 0;

    const badges = [
      {
        id: 'b1',
        name: 'First Community Contribution',
        text: 'Published or replied in the anonymous community.',
        earned: actions.some((a: string) => a.startsWith('COMM_')),
      },
      {
        id: 'b2',
        name: 'Mock Test Challenger',
        text: 'Completed a timed or practice MCQ mock test.',
        earned: (attempts || []).length > 0,
      },
      {
        id: 'b3',
        name: 'Exam Ready (70%+)',
        text: 'Scored 70% or higher on a VTU MCQ mock test.',
        earned: (attempts || []).some((a: any) => Number(a.percentage) >= 70),
      },
      {
        id: 'b4',
        name: 'Peer Helper',
        text: 'Replied to 3 or more student doubts.',
        earned: actions.filter((a: string) => a.startsWith('COMM_REPLY:')).length >= 3,
      },
      {
        id: 'b5',
        name: 'Century Scholar',
        text: 'Reached 100+ verified academic points.',
        earned: points >= 100,
      },
    ];

    return apiSuccess({
      points,
      streak,
      badges,
      transactions: logs || [],
    });
  } catch (err: any) {
    return apiError(err?.message || 'Failed to fetch rewards summary.', 500);
  }
}
