/**
 * Helper to trigger due study reminders into real notifications in Supabase.
 */
export async function syncDueRemindersToNotifications(
  admin: any,
  userId: string,
  role: string
) {
  const nowIso = new Date().toISOString();
  const { data: dueReminders } = await admin
    .from('reminders')
    .select('*')
    .eq('user_id', userId)
    .eq('is_triggered', false)
    .lte('remind_at', nowIso);

  if (!dueReminders || dueReminders.length === 0) return;

  for (const r of dueReminders) {
    await admin
      .from('notifications')
      .upsert(
        {
          user_id: userId,
          target_role: role,
          type: 'reminder',
          title: 'Study Reminder Due',
          message: r.subject_code ? `[${r.subject_code}] ${r.title}` : r.title,
          link: '/app/dashboard',
          source_key: `REMINDER:${r.id}`,
        },
        { onConflict: 'user_id,source_key', ignoreDuplicates: true }
      );

    await admin
      .from('reminders')
      .update({ is_triggered: true })
      .eq('id', r.id)
      .eq('user_id', userId);
  }
}
