// POST /api/community/report — Community report & auto-hide moderation
import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/errors';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireRole } from '@/lib/auth';

export async function POST(req: NextRequest) {
  const gate = await requireRole(req);
  if ('errorResponse' in gate) return gate.errorResponse;

  try {
    const body = await req.json();
    const target_type = body?.target_type === 'reply' ? 'reply' : 'post';
    const target_id = typeof body?.target_id === 'string' ? body.target_id : '';
    const reason = typeof body?.reason === 'string' ? body.reason.trim() : 'Inappropriate content';

    if (!target_id) return apiError('target_id is required.', 400);

    const admin = createAdminClient();
    const { error: repErr } = await admin
      .from('community_reports')
      .insert({
        target_type,
        target_id,
        reporter_id: gate.auth.user.id,
        reason,
      });

    if (repErr) {
      if (/duplicate|unique/i.test(repErr.message)) {
        return apiError('You have already reported this item.', 409);
      }
      throw new Error(repErr.message);
    }

    const table = target_type === 'reply' ? 'community_replies' : 'community_posts';
    const { count } = await admin
      .from('community_reports')
      .select('id', { count: 'exact', head: true })
      .eq('target_type', target_type)
      .eq('target_id', target_id);

    const totalReports = count || 1;
    await admin
      .from(table)
      .update({
        report_count: totalReports,
        is_hidden: totalReports >= 3,
      })
      .eq('id', target_id);

    return apiSuccess({ reported: true, hidden: totalReports >= 3 });
  } catch (err: any) {
    return apiError(err?.message || 'Failed to submit report.', 500);
  }
}
