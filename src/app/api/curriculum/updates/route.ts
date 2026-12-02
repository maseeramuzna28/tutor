// GET & POST /api/curriculum/updates — Real Faculty announcements & learning resources in Supabase
import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/errors';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireRole } from '@/lib/auth';

export async function GET(req: NextRequest) {
  const gate = await requireRole(req);
  if ('errorResponse' in gate) return gate.errorResponse;

  try {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from('curriculum_posts')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(30);

    if (error) throw new Error(error.message);

    const formatted = (data || []).map((row: any) => ({
      id: row.id,
      title: row.title,
      body: row.body,
      course: 'VTU 2022 Scheme',
      section: 'All Sections',
      effective: row.created_at?.slice(0, 10) || '',
      publishedAt: row.created_at,
    }));

    return apiSuccess(formatted);
  } catch (err: any) {
    return apiError(err?.message || 'Failed to load curriculum updates.', 500);
  }
}

export async function POST(req: NextRequest) {
  const gate = await requireRole(req, 'faculty');
  if ('errorResponse' in gate) return gate.errorResponse;

  try {
    const body = await req.json();
    const title = typeof body?.title === 'string' ? body.title.trim() : '';
    const updateBody = typeof body?.body === 'string' ? body.body.trim() : '';
    const course = typeof body?.course === 'string' ? body.course.trim() : 'VTU';

    if (title.length < 4 || updateBody.length < 10) {
      return apiError('Title (min 4 chars) and announcement body (min 10 chars) are required.', 400);
    }

    const admin = createAdminClient();
    const { data, error } = await admin
      .from('curriculum_posts')
      .insert({
        faculty_id: gate.auth.user.id,
        title: `[${course}] ${title}`,
        body: updateBody,
      })
      .select()
      .single();

    if (error) throw new Error(error.message);

    // Notify students about faculty announcement
    await admin.from('notifications').insert({
      user_id: null,
      target_role: 'student',
      type: 'announcement',
      title: `[${course}] ${title}`,
      message: updateBody.slice(0, 140),
      link: '/app/dashboard',
      source_key: `CURRICULUM:${data.id}`,
    });

    return apiSuccess(
      {
        id: data.id,
        title: data.title,
        body: data.body,
        course,
        section: body?.section || 'A',
        effective: body?.effective || data.created_at.slice(0, 10),
        publishedAt: data.created_at,
      },
      201
    );
  } catch (err: any) {
    return apiError(err?.message || 'Failed to publish update.', 500);
  }
}
