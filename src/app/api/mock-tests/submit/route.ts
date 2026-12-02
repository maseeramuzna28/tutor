// POST /api/mock-tests/submit — Server-validated MCQ scoring, persistence, points, and notification
import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/errors';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireRole } from '@/lib/auth';
import { awardPoints } from '@/lib/points/engine';

export async function POST(req: NextRequest) {
  const gate = await requireRole(req, 'student');
  if ('errorResponse' in gate) return gate.errorResponse;

  try {
    const body = await req.json();
    const subject_code = typeof body?.subject_code === 'string' ? body.subject_code.trim() : 'VTU';
    const module_number = body?.module_number ? Number(body.module_number) : null;
    const mode = body?.mode === 'timed' ? 'timed' : 'practice';
    const answers = Array.isArray(body?.answers) ? body.answers : [];

    if (answers.length === 0) {
      return apiError('No answers submitted.', 400);
    }

    const questionIds = answers.map((a: any) => a.questionId).filter(Boolean);
    const admin = createAdminClient();

    const { data: dbQuestions, error } = await admin
      .from('mock_test_questions')
      .select('id, question_text, options, correct_index, explanation, source_ref')
      .in('id', questionIds);

    if (error) throw new Error(error.message);
    const qMap = new Map<string, any>((dbQuestions || []).map((q: any) => [q.id, q]));

    let correctCount = 0;
    const gradedAnswers = answers.map((a: any) => {
      const q = qMap.get(a.questionId);
      if (!q) return null;
      const selectedIndex = typeof a.selectedIndex === 'number' ? a.selectedIndex : -1;
      const isCorrect = selectedIndex === Number(q.correct_index);
      if (isCorrect) correctCount += 1;
      return {
        questionId: q.id,
        question_text: q.question_text,
        options: q.options,
        selectedIndex,
        correctIndex: Number(q.correct_index),
        isCorrect,
        explanation: q.explanation,
        source_ref: q.source_ref,
      };
    }).filter(Boolean);

    const totalQuestions = gradedAnswers.length;
    if (totalQuestions === 0) {
      return apiError('Submitted question IDs were not found.', 400);
    }

    const percentage = Math.round((correctCount / totalQuestions) * 10000) / 100;
    // Award 2 pts per correct answer + 5 bonus for >= 70%
    const scorePoints = correctCount * 2 + (percentage >= 70 ? 5 : 0);

    const { data: attempt, error: attemptErr } = await admin
      .from('test_attempts')
      .insert({
        user_id: gate.auth.user.id,
        subject_code,
        module_number,
        mode,
        total_questions: totalQuestions,
        correct_count: correctCount,
        score_points: scorePoints,
        percentage,
        answers_json: gradedAnswers,
      })
      .select()
      .single();

    if (attemptErr) throw new Error(attemptErr.message);

    // Server-side idempotent points award per test attempt ID
    let pointsResult = null;
    if (scorePoints > 0) {
      pointsResult = await awardPoints(
        gate.auth.user.id,
        `MOCK_TEST:${attempt.id}`,
        scorePoints
      );
    }

    // Create notification for test result
    await admin
      .from('notifications')
      .upsert(
        {
          user_id: gate.auth.user.id,
          target_role: 'student',
          type: 'test_result',
          title: `Mock Test Result: ${subject_code}`,
          message: `Scored ${correctCount}/${totalQuestions} (${percentage}%) in ${mode} mode. Earned +${pointsResult?.awarded ?? 0} pts.`,
          link: '/app/rush-hours',
          source_key: `TEST:${attempt.id}`,
        },
        { onConflict: 'user_id,source_key', ignoreDuplicates: true }
      );

    return apiSuccess({
      attemptId: attempt.id,
      totalQuestions,
      correctCount,
      percentage,
      scorePoints,
      pointsAwarded: pointsResult?.awarded ?? 0,
      results: gradedAnswers,
    });
  } catch (err: any) {
    return apiError(err?.message || 'Failed to grade mock test.', 500);
  }
}
