// GET & POST /api/confusion — Classroom Confusion Map & Faculty Topic Completion
import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/errors';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireRole } from '@/lib/auth';

export async function GET(req: NextRequest) {
  const gate = await requireRole(req);
  if ('errorResponse' in gate) return gate.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const subject = searchParams.get('subject') || '';
    const semester = searchParams.get('semester') || '';
    const moduleNum = searchParams.get('module') || '';

    const admin = createAdminClient();
    let topicQuery = admin
      .from('confusion_topics')
      .select('*')
      .order('module_number', { ascending: true })
      .order('created_at', { ascending: false });

    if (subject) topicQuery = topicQuery.eq('subject_code', subject);
    if (semester && semester !== 'all') topicQuery = topicQuery.eq('semester', Number(semester));
    if (moduleNum && moduleNum !== 'all') topicQuery = topicQuery.eq('module_number', Number(moduleNum));

    const [{ data: topics, error }, { data: votes }] = await Promise.all([
      topicQuery,
      admin.from('confusion_votes').select('topic_id, user_id, vote'),
    ]);

    if (error) throw new Error(error.message);

    const agg = new Map<string, { understood: number; need: number; myVote: string | null }>();
    for (const v of votes || []) {
      const entry = agg.get(v.topic_id) || { understood: 0, need: 0, myVote: null };
      if (v.vote === 'understood') entry.understood += 1;
      else entry.need += 1;
      if (v.user_id === gate.auth.user.id) {
        entry.myVote = v.vote;
      }
      agg.set(v.topic_id, entry);
    }

    const formatted = (topics || []).map((t: any) => {
      const c = agg.get(t.id) || { understood: 0, need: 0, myVote: null };
      const total = c.understood + c.need;
      return {
        ...t,
        totalResponses: total,
        understoodCount: c.understood,
        needExplanationCount: c.need,
        understoodPct: total > 0 ? Math.round((c.understood / total) * 100) : 0,
        confusionPct: total > 0 ? Math.round((c.need / total) * 100) : 0,
        myVote: c.myVote,
      };
    });

    return apiSuccess(formatted);
  } catch (err: any) {
    return apiError(err?.message || 'Failed to load confusion map.', 500);
  }
}

export async function POST(req: NextRequest) {
  // Faculty-only: Mark a topic as completed and notify students
  const gate = await requireRole(req, 'faculty');
  if ('errorResponse' in gate) return gate.errorResponse;

  try {
    const body = await req.json();
    const subject_code = typeof body?.subject_code === 'string' ? body.subject_code.trim() : '';
    const semester = Math.min(8, Math.max(1, Number(body?.semester) || 5));
    const module_number = Math.min(5, Math.max(1, Number(body?.module_number) || 1));
    const topic_name = typeof body?.topic_name === 'string' ? body.topic_name.trim() : '';
    const is_completed = body?.is_completed !== false;

    if (!subject_code || topic_name.length < 2) {
      return apiError('Subject code and topic name are required.', 400);
    }

    const admin = createAdminClient();
    const { data, error } = await admin
      .from('confusion_topics')
      .upsert(
        {
          subject_code,
          semester,
          module_number,
          topic_name,
          is_completed,
          completed_at: is_completed ? new Date().toISOString() : null,
          faculty_id: gate.auth.user.id,
        },
        { onConflict: 'subject_code,module_number,topic_name' }
      )
      .select()
      .single();

    if (error) throw new Error(error.message);

    if (is_completed) {
      await admin
        .from('notifications')
        .upsert(
          {
            user_id: null,
            target_role: 'student',
            type: 'topic_completed',
            title: `Topic Completed: ${topic_name}`,
            message: `${subject_code} (Module ${module_number}) — "${topic_name}" was marked completed. Submit whether you understood or need more explanation.`,
            link: '/app/confusion',
            source_key: `TOPIC_DONE:${data.id}`,
          },
          { onConflict: 'user_id,source_key', ignoreDuplicates: true }
        );
    }

    return apiSuccess(data, 201);
  } catch (err: any) {
    return apiError(err?.message || 'Failed to update topic completion.', 500);
  }
}
