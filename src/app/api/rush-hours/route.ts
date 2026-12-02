// GET & POST /api/rush-hours — 3-Layer VTU Exam Prep backed by Supabase
import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/errors';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireRole } from '@/lib/auth';

function normalizeClusterKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 3 && !['explain', 'define', 'what', 'write', 'short', 'notes', 'marks', 'with', 'state', 'prove'].includes(w))
    .slice(0, 6)
    .sort()
    .join('_');
}

export async function GET(req: NextRequest) {
  const gate = await requireRole(req);
  if ('errorResponse' in gate) return gate.errorResponse;

  try {
    const { searchParams } = new URL(req.url);
    const subject = searchParams.get('subject') || '';
    const semester = searchParams.get('semester') || '';
    const moduleNum = searchParams.get('module') || '';
    const examYear = searchParams.get('year') || '';

    const admin = createAdminClient();
    const isFaculty = gate.auth.profile.role === 'faculty';

    let pyqQuery = admin
      .from('pyq_questions')
      .select('*, pyq_papers(title, exam_year)')
      .order('exam_year', { ascending: false })
      .order('module_number', { ascending: true });

    let impQuery = admin
      .from('faculty_important_questions')
      .select('*')
      .order('created_at', { ascending: false });

    if (!isFaculty) {
      impQuery = impQuery.eq('is_published', true);
    }
    if (subject) {
      pyqQuery = pyqQuery.eq('subject_code', subject);
      impQuery = impQuery.eq('subject_code', subject);
    }
    if (semester && semester !== 'all') {
      pyqQuery = pyqQuery.eq('semester', Number(semester));
      impQuery = impQuery.eq('semester', Number(semester));
    }
    if (moduleNum && moduleNum !== 'all') {
      pyqQuery = pyqQuery.eq('module_number', Number(moduleNum));
      impQuery = impQuery.eq('module_number', Number(moduleNum));
    }
    if (examYear && examYear !== 'all') {
      pyqQuery = pyqQuery.eq('exam_year', examYear);
    }

    const [{ data: pyqs }, { data: impQuestions }, { data: papers }] = await Promise.all([
      pyqQuery,
      impQuery,
      admin.from('pyq_papers').select('*').order('created_at', { ascending: false }),
    ]);

    // Layer 2: Analyze actual PYQ collection to compute genuine occurrence frequencies (no invented counts)
    const groups = new Map<
      string,
      {
        clusterKey: string;
        subject_code: string;
        semester: number;
        module_number: number;
        marks: number;
        representativeQuestion: string;
        occurrenceCount: number;
        yearsAppeared: string[];
      }
    >();

    for (const q of pyqs || []) {
      const key = `${q.subject_code}_${q.module_number}_${q.cluster_key || normalizeClusterKey(q.question_text)}`;
      const existing = groups.get(key);
      if (existing) {
        existing.occurrenceCount += 1;
        if (q.exam_year && !existing.yearsAppeared.includes(q.exam_year)) {
          existing.yearsAppeared.push(q.exam_year);
        }
      } else {
        groups.set(key, {
          clusterKey: key,
          subject_code: q.subject_code,
          semester: q.semester,
          module_number: q.module_number,
          marks: q.marks,
          representativeQuestion: q.question_text,
          occurrenceCount: 1,
          yearsAppeared: q.exam_year ? [q.exam_year] : [],
        });
      }
    }

    const mostAppeared = Array.from(groups.values())
      .sort((a, b) => b.occurrenceCount - a.occurrenceCount);

    return apiSuccess({
      pyqs: pyqs || [],
      mostAppeared,
      facultyImportantQuestions: impQuestions || [],
      papers: papers || [],
    });
  } catch (err: any) {
    return apiError(err?.message || 'Failed to load Rush Hours data.', 500);
  }
}

export async function POST(req: NextRequest) {
  // Faculty-only: publish important question & trigger student notification
  const gate = await requireRole(req, 'faculty');
  if ('errorResponse' in gate) return gate.errorResponse;

  try {
    const body = await req.json();
    const subject_code = typeof body?.subject_code === 'string' ? body.subject_code.trim() : '';
    const semester = Math.min(8, Math.max(1, Number(body?.semester) || 5));
    const module_number = Math.min(5, Math.max(1, Number(body?.module_number) || 1));
    const question_text = typeof body?.question_text === 'string' ? body.question_text.trim() : '';
    const explanation = typeof body?.explanation === 'string' ? body.explanation.trim() : null;
    const reference_url = typeof body?.reference_url === 'string' ? body.reference_url.trim() : null;
    const is_published = body?.is_published !== false;

    if (!subject_code || question_text.length < 10) {
      return apiError('Subject code and a clear question (min 10 chars) are required.', 400);
    }

    const admin = createAdminClient();
    const { data, error } = await admin
      .from('faculty_important_questions')
      .insert({
        faculty_id: gate.auth.user.id,
        subject_code,
        semester,
        module_number,
        question_text,
        explanation,
        reference_url,
        is_published,
      })
      .select()
      .single();

    if (error) throw new Error(error.message);

    if (is_published) {
      await admin.from('notifications').insert({
        user_id: null,
        target_role: 'student',
        type: 'important_question',
        title: `New Important Question (${subject_code} · M${module_number})`,
        message: question_text.slice(0, 140),
        link: '/app/rush-hours',
        source_key: `IMPQ:${data.id}`,
      });
    }

    return apiSuccess(data, 201);
  } catch (err: any) {
    return apiError(err?.message || 'Failed to publish important question.', 500);
  }
}
