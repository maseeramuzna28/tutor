// GET /api/rewards/leaderboard — Real Live Student Leaderboard from Supabase safe_leaderboard
import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/errors';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireRole } from '@/lib/auth';

export async function GET(req: NextRequest) {
  const gate = await requireRole(req);
  if ('errorResponse' in gate) return gate.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const scope = (searchParams.get('scope') || 'all') as 'college' | 'all' | 'class';
    const admin = createAdminClient();

    let query = admin
      .from('safe_leaderboard')
      .select('rank, public_name, display_name, college, branch, semester, points, streak')
      .order('points', { ascending: false })
      .limit(50);

    if (scope === 'college' && gate.auth.profile.college) {
      query = query.eq('college', gate.auth.profile.college);
    } else if (scope === 'class' && gate.auth.profile.branch) {
      query = query.eq('branch', gate.auth.profile.branch).eq('semester', gate.auth.profile.semester || 5);
    }

    const { data, error } = await query;
    if (error) throw new Error(error.message);

    // Never expose private student names or USNs on public rankings — show display name ONLY for current user, otherwise anonymous_alias / public_name
    const ranked = (data || []).map((row: any, idx: number) => {
      const isYou =
        row.public_name === gate.auth.profile.anonymous_alias ||
        row.display_name === gate.auth.profile.display_name;
      return {
        rank: idx + 1,
        name: isYou ? `${row.display_name || row.public_name} (You)` : row.public_name,
        alias: row.public_name,
        college: row.college,
        branch: row.branch,
        semester: row.semester,
        points: Number(row.points) || 0,
        streak: Number(row.streak) || 0,
        you: isYou,
      };
    });

    return apiSuccess(ranked);
  } catch (err: any) {
    return apiError(err?.message || 'Failed to fetch live leaderboard.', 500);
  }
}
