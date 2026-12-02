// GET /api/notifications — Real database notifications & due reminder sync
import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/errors';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireRole } from '@/lib/auth';
import { syncDueRemindersToNotifications } from '@/lib/reminders';

export async function GET(req: NextRequest) {
  const gate = await requireRole(req);
  if ('errorResponse' in gate) return gate.errorResponse;

  try {
    const admin = createAdminClient();
    const userId = gate.auth.user.id;
    const role = gate.auth.profile.role;

    await syncDueRemindersToNotifications(admin, userId, role);

    const { data, error } = await admin
      .from('notifications')
      .select('*')
      .or(`user_id.eq.${userId},and(user_id.is.null,target_role.in.(${role},all))`)
      .order('created_at', { ascending: false })
      .limit(40);

    if (error) throw new Error(error.message);
    return apiSuccess(data || []);
  } catch (err: any) {
    return apiError(err?.message || 'Failed to fetch notifications.', 500);
  }
}
