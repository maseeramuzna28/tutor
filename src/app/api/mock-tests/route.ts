// GET & POST /api/mock-tests — DB-backed MCQ question sets (no static hardcoded banks)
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
    const moduleNum = searchParams.get('module') || '';
    const limit = Math.min(25, Math.max(1, Number(searchParams.get('limit')) || 10));
    const randomize = searchParams.get('randomize') !== 'false';

    const admin = createAdminClient();
    let query = admin
      .from('mock_test_questions')
      .select('id, subject_code, semester, module_number, question_text, options, source_ref, created_at');

    if (subject) query = query.eq('subject_code', subject);
    if (moduleNum && moduleNum !== 'all') query = query.eq('module_number', Number(moduleNum));

    const { data, error } = await query;
    if (error) throw new Error(error.message);

    let list = data || [];
    if (randomize && list.length > 1) {
      list = [...list].sort(() => Math.random() - 0.5);
    }

    const { data: attempts } = await admin
      .from('test_attempts')
      .select('id, subject_code, module_number, mode, total_questions, correct_count, score_points, percentage, created_at')
      .eq('user_id', gate.auth.user.id)
      .order('created_at', { ascending: false })
      .limit(10);

    return apiSuccess({
      questions: list.slice(0, limit),
      totalAvailable: (data || []).length,
      attempts: attempts || [],
    });
  } catch (err: any) {
    return apiError(err?.message || 'Failed to load mock test questions.', 500);
  }
}

export async function POST(req: NextRequest) {
  // Faculty-only: create MCQ question in database
  const gate = await requireRole(req, 'faculty');
  if ('errorResponse' in gate) return gate.errorResponse;

  try {
    const body = await req.json();
    const subject_code = typeof body?.subject_code === 'string' ? body.subject_code.trim() : '';
    const semester = Math.min(8, Math.max(1, Number(body?.semester) || 5));
    const module_number = Math.min(5, Math.max(1, Number(body?.module_number) || 1));
    const question_text = typeof body?.question_text === 'string' ? body.question_text.trim() : '';
    const options = Array.isArray(body?.options) ? body.options.map((o: any) => String(o).trim()) : [];
    const correct_index = Number(body?.correct_index);
    const explanation = typeof body?.explanation === 'string' ? body.explanation.trim() : '';
    const source_ref = typeof body?.source_ref === 'string' ? body.source_ref.trim() : null;

    if (!subject_code || question_text.length < 8) {
      return apiError('Subject code and question text are required.', 400);
    }
    if (options.length !== 4 || options.some((o: string) => !o)) {
      return apiError('Exactly 4 non-empty options are required for an MCQ.', 400);
    }
    if (Number.isNaN(correct_index) || correct_index < 0 || correct_index > 3) {
      return apiError('correct_index must be 0, 1, 2, or 3.', 400);
    }

    const admin = createAdminClient();
    const { data, error } = await admin
      .from('mock_test_questions')
      .insert({
        subject_code,
        semester,
        module_number,
        question_text,
        options,
        correct_index,
        explanation: explanation || 'Verified answer.',
        source_ref,
        created_by: gate.auth.user.id,
      })
      .select()
      .single();

    if (error) throw new Error(error.message);
    return apiSuccess(data, 201);
  } catch (err: any) {
    return apiError(err?.message || 'Failed to add MCQ question.', 500);
  }
}
