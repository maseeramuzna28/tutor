// GET & POST /api/reminders — Study reminders with automatic due-notification triggering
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
    await syncDueRemindersToNotifications(admin, gate.auth.user.id, gate.auth.profile.role);

    const { data, error } = await admin
      .from('reminders')
      .select('*')
      .eq('user_id', gate.auth.user.id)
      .order('remind_at', { ascending: true });

    if (error) throw new Error(error.message);
    return apiSuccess(data || []);
  } catch (err: any) {
    return apiError(err?.message || 'Failed to fetch reminders.', 500);
  }
}

export async function POST(req: NextRequest) {
  const gate = await requireRole(req);
  if ('errorResponse' in gate) return gate.errorResponse;

  try {
    const body = await req.json();
    const title = typeof body?.title === 'string' ? body.title.trim() : '';
    const subject_code = typeof body?.subject_code === 'string' ? body.subject_code.trim() || null : null;
    const remind_at = typeof body?.remind_at === 'string' ? body.remind_at : '';

    if (!title || title.length < 2) {
      return apiError('Reminder title must be at least 2 characters.', 400);
    }
    if (!remind_at || Number.isNaN(Date.parse(remind_at))) {
      return apiError('Valid reminder date and time are required.', 400);
    }

    const admin = createAdminClient();
    const { data, error } = await admin
      .from('reminders')
      .insert({
        user_id: gate.auth.user.id,
        title,
        subject_code,
        remind_at: new Date(remind_at).toISOString(),
        is_triggered: false,
      })
      .select()
      .single();

    if (error) throw new Error(error.message);
    await syncDueRemindersToNotifications(admin, gate.auth.user.id, gate.auth.profile.role);
    return apiSuccess(data, 201);
  } catch (err: any) {
    return apiError(err?.message || 'Failed to create reminder.', 500);
  }
}
