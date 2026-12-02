// GET & POST /api/notebook — Private "My Notebook" entries for saving AI Tutor answers
import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/errors';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireRole } from '@/lib/auth';

export async function GET(req: NextRequest) {
  const gate = await requireRole(req);
  if ('errorResponse' in gate) return gate.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const q = (searchParams.get('q') || '').trim().toLowerCase();
    const mode = searchParams.get('mode') || '';
    const subject = searchParams.get('subject') || '';

    const admin = createAdminClient();
    let query = admin
      .from('notebook_entries')
      .select('*')
      .eq('user_id', gate.auth.user.id)
      .order('created_at', { ascending: false });

    if (mode === 'vtu' || mode === 'general') {
      query = query.eq('mode', mode);
    }
    if (subject) {
      query = query.eq('subject_code', subject);
    }

    const { data, error } = await query;
    if (error) throw new Error(error.message);

    let entries = data || [];
    if (q) {
      entries = entries.filter(
        (item: any) =>
          (item.question || '').toLowerCase().includes(q) ||
          (item.answer_text || '').toLowerCase().includes(q) ||
          (item.topic || '').toLowerCase().includes(q) ||
          (item.subject_code || '').toLowerCase().includes(q)
      );
    }

    return apiSuccess(entries);
  } catch (err: any) {
    return apiError(err?.message || 'Failed to load notebook entries.', 500);
  }
}

export async function POST(req: NextRequest) {
  const gate = await requireRole(req);
  if ('errorResponse' in gate) return gate.errorResponse;

  try {
    const body = await req.json();
    const question = typeof body?.question === 'string' ? body.question.trim() : '';
    const answer_text = typeof body?.answer_text === 'string' ? body.answer_text.trim() : '';
    const steps = Array.isArray(body?.steps) ? body.steps : [];
    const mode = body?.mode === 'general' ? 'general' : 'vtu';
    const subject_code = typeof body?.subject_code === 'string' ? body.subject_code.trim() || null : null;
    const topic = typeof body?.topic === 'string' ? body.topic.trim() || null : null;
    const citations = Array.isArray(body?.citations) ? body.citations : [];
    const tags = Array.isArray(body?.tags) ? body.tags : [];

    if (!question || !answer_text) {
      return apiError('Question and answer text are required to save to My Notebook.', 400);
    }

    const admin = createAdminClient();
    const { data, error } = await admin
      .from('notebook_entries')
      .insert({
        user_id: gate.auth.user.id,
        question,
        answer_text,
        steps,
        mode,
        subject_code,
        topic,
        citations,
        tags,
      })
      .select()
      .single();

    if (error) throw new Error(error.message);
    return apiSuccess(data, 201);
  } catch (err: any) {
    return apiError(err?.message || 'Failed to save notebook entry.', 500);
  }
}
