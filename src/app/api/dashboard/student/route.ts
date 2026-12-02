// GET /api/dashboard/student — Real Student Dashboard data aggregated in parallel from Supabase
import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/errors';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireRole } from '@/lib/auth';
import { syncDueRemindersToNotifications } from '@/lib/reminders';

export async function GET(req: NextRequest) {
  const gate = await requireRole(req, 'student');
  if ('errorResponse' in gate) return gate.errorResponse;

  try {
    const admin = createAdminClient();
    const userId = gate.auth.user.id;

    // Trigger any due reminders into notifications
    await syncDueRemindersToNotifications(admin, userId, 'student');

    const [
      { data: tasks },
      { data: reminders },
      { data: conversations },
      { data: questions },
      { data: leaderboardRows },
      { data: notifs },
      { data: subjects },
      { data: testAttempts },
      { data: announcements },
      { data: confusionVotes },
    ] = await Promise.all([
      admin
        .from('tasks')
        .select('*')
        .eq('user_id', userId)
        .order('completed', { ascending: true })
        .order('created_at', { ascending: false })
        .limit(30),
      admin
        .from('reminders')
        .select('*')
        .eq('user_id', userId)
        .order('remind_at', { ascending: true })
        .limit(15),
      admin
        .from('ai_conversations')
        .select('id, mode, branch, semester, subject_code, title, updated_at')
        .eq('user_id', userId)
        .order('updated_at', { ascending: false })
        .limit(10),
      admin
        .from('questions')
        .select('id, text, subject, created_at, resolution_status')
        .eq('author_id', userId)
        .order('created_at', { ascending: false })
        .limit(10),
      admin
        .from('safe_leaderboard')
        .select('*')
        .order('rank', { ascending: true })
        .limit(50),
      admin
        .from('notifications')
        .select('*')
        .or(`user_id.eq.${userId},and(user_id.is.null,target_role.in.(student,all))`)
        .order('created_at', { ascending: false })
        .limit(10),
      admin
        .from('subjects')
        .select('code, name, short_name, semester')
        .order('semester', { ascending: true })
        .order('code', { ascending: true }),
      admin
        .from('test_attempts')
        .select('id, subject_code, percentage, created_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(30),
      admin
        .from('curriculum_posts')
        .select('id, title, body, created_at')
        .order('created_at', { ascending: false })
        .limit(5),
      admin
        .from('confusion_votes')
        .select('topic_id, vote, updated_at')
        .eq('user_id', userId),
    ]);

    const myRankEntry = (leaderboardRows || []).find(
      (r: any) =>
        r.public_name === gate.auth.profile.anonymous_alias ||
        r.display_name === gate.auth.profile.display_name
    );

    const recentTutorActivity =
      (conversations || []).length > 0
        ? (conversations || []).map((c: any) => ({
            id: c.id,
            title: c.title,
            mode: c.mode,
            subject_code: c.subject_code,
            updated_at: c.updated_at,
            isConversation: true,
          }))
        : (questions || []).map((q: any) => ({
            id: q.id,
            title: q.text,
            mode: q.subject && q.subject !== 'General' ? 'vtu' : 'general',
            subject_code: q.subject || null,
            updated_at: q.created_at,
            isConversation: false,
          }));

    // Real Study Streak in DAYS from distinct active dates
    const activeDates = new Set<string>();
    for (const item of [
      ...(tasks || []),
      ...(conversations || []),
      ...(testAttempts || []),
      ...(questions || []),
    ]) {
      const ts = item.updated_at || item.created_at;
      if (typeof ts === 'string' && ts.length >= 10) {
        activeDates.add(ts.slice(0, 10));
      }
    }
    const studyStreakDays = Math.max(Number(gate.auth.profile.streak) || 0, activeDates.size);

    // Real Subject Progress (sorted lowest first to highlight weak areas)
    const subjectProgress = (subjects || []).map((subj: any) => {
      const code = String(subj.code || '').toUpperCase();
      const subjTests = (testAttempts || []).filter(
        (t: any) => String(t.subject_code || '').toUpperCase() === code
      );
      const subjConvs = (conversations || []).filter(
        (c: any) => String(c.subject_code || '').toUpperCase() === code
      );
      const subjTasks = (tasks || []).filter(
        (t: any) => String(t.subject_code || '').toUpperCase() === code
      );
      const completedTasksCount = subjTasks.filter((t: any) => t.completed).length;

      let pct = 0;
      if (subjTests.length > 0) {
        const avgTest =
          subjTests.reduce((acc: number, t: any) => acc + Number(t.percentage || 0), 0) /
          subjTests.length;
        pct = Math.round(avgTest);
      } else if (subjConvs.length > 0 || subjTasks.length > 0) {
        const taskScore = subjTasks.length > 0 ? (completedTasksCount / subjTasks.length) * 60 : 0;
        const convScore = Math.min(40, subjConvs.length * 15);
        pct = Math.min(100, Math.round(taskScore + convScore));
      }

      return {
        code: subj.code,
        name: subj.short_name || subj.name,
        fullName: subj.name,
        semester: subj.semester,
        progress: pct,
        testsTaken: subjTests.length,
        sessionsCount: subjConvs.length,
      };
    });

    const activeSubjectsWithData = subjectProgress.filter((s: any) => s.progress > 0);
    const overallProgress =
      activeSubjectsWithData.length > 0
        ? Math.round(
            activeSubjectsWithData.reduce((acc: number, s: any) => acc + s.progress, 0) /
              activeSubjectsWithData.length
          )
        : 0;

    // Sort lowest progress first when any progress exists
    const sortedProgress = [...subjectProgress].sort((a, b) => a.progress - b.progress);

    // Real Upcoming Events (future reminders + recent faculty curriculum announcements)
    const nowMs = Date.now();
    const upcomingEvents = [
      ...(reminders || [])
        .filter((r: any) => !r.is_triggered && Date.parse(r.remind_at) >= nowMs - 3600_000)
        .map((r: any) => ({
          id: `rem-${r.id}`,
          kind: 'Reminder',
          title: r.subject_code ? `${r.subject_code} — ${r.title}` : r.title,
          when: r.remind_at,
          href: '/app/rush-hours',
        })),
      ...(announcements || []).map((a: any) => ({
        id: `ann-${a.id}`,
        kind: 'Announcement',
        title: a.title,
        when: a.created_at,
        href: '/app/notifications',
      })),
    ]
      .sort((a, b) => Date.parse(a.when) - Date.parse(b.when))
      .slice(0, 5);

    return apiSuccess({
      user: {
        ...gate.auth.profile,
        email: gate.auth.user.email,
      },
      tasks: tasks || [],
      reminders: reminders || [],
      recentTutorActivity,
      subjectsCount: (subjects || []).length,
      overallProgress,
      studyStreakDays,
      subjectProgress: sortedProgress,
      hasAnyProgress: activeSubjectsWithData.length > 0 || (confusionVotes || []).length > 0,
      upcomingEvents,
      leaderboardPreview: (leaderboardRows || []).slice(0, 5).map((r: any) => ({
        rank: Number(r.rank),
        name: r.display_name || r.public_name,
        alias: r.public_name,
        college: r.college,
        points: Number(r.points) || 0,
        isCurrent:
          r.public_name === gate.auth.profile.anonymous_alias ||
          r.display_name === gate.auth.profile.display_name,
      })),
      myRank: myRankEntry ? Number(myRankEntry.rank) : null,
      notifications: notifs || [],
      unreadCount: (notifs || []).length,
    });
  } catch (err: any) {
    return apiError(err?.message || 'Failed to load student dashboard.', 500);
  }
}
