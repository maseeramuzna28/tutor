// GET & PUT /api/profile — Strictly private user profile management
import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/errors';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireRole } from '@/lib/auth';

export async function GET(req: NextRequest) {
  const gate = await requireRole(req);
  if ('errorResponse' in gate) return gate.errorResponse;

  const p = gate.auth.profile;
  return apiSuccess({
    id: p.id,
    email: gate.auth.user.email,
    name: p.display_name,
    username: p.username || '',
    usn: p.usn || '',
    role: p.role,
    college: p.college || '',
    branch: p.branch || 'CSE',
    semester: p.semester || 5,
    bio: p.bio || '',
    avatar_url: p.avatar_url || '',
    anonymous_alias: p.anonymous_alias || '',
    points: p.points || 0,
    streak: p.streak || 0,
  });
}

export async function PUT(req: NextRequest) {
  const gate = await requireRole(req);
  if ('errorResponse' in gate) return gate.errorResponse;

  try {
    const body = await req.json();
    const display_name = typeof body?.name === 'string' ? body.name.trim() : '';
    const username = typeof body?.username === 'string' ? body.username.trim().replace(/[^a-z0-9_]/gi, '') : '';
    const usn = typeof body?.usn === 'string' ? body.usn.trim().toUpperCase() : '';
    const college = typeof body?.college === 'string' ? body.college.trim() : gate.auth.profile.college;
    const branch = body?.branch === 'CSE-AIML' ? 'CSE-AIML' : 'CSE';
    const semester = Math.min(8, Math.max(1, Number(body?.semester) || gate.auth.profile.semester || 5));
    const bio = typeof body?.bio === 'string' ? body.bio.trim().slice(0, 280) : '';
    const avatar_url = typeof body?.avatar_url === 'string' ? body.avatar_url.trim() : null;

    if (display_name.length < 2) {
      return apiError('Full name must be at least 2 characters.', 400);
    }

    const admin = createAdminClient();
    const updates: Record<string, any> = {
      display_name,
      college,
      branch,
      semester,
      bio,
      avatar_url: avatar_url || null,
      updated_at: new Date().toISOString(),
    };
    if (username) updates.username = username;
    if (gate.auth.profile.role === 'student') updates.usn = usn || null;

    const { data, error } = await admin
      .from('users')
      .update(updates)
      .eq('id', gate.auth.user.id)
      .select()
      .single();

    if (error) {
      if (/duplicate|username/i.test(error.message)) {
        return apiError('That username is already taken. Try another one.', 409);
      }
      throw new Error(error.message);
    }

    return apiSuccess({
      id: data.id,
      email: gate.auth.user.email,
      name: data.display_name,
      username: data.username || '',
      usn: data.usn || '',
      role: data.role,
      college: data.college,
      branch: data.branch,
      semester: data.semester,
      bio: data.bio || '',
      avatar_url: data.avatar_url || '',
      anonymous_alias: data.anonymous_alias || '',
      points: data.points || 0,
      streak: data.streak || 0,
    });
  } catch (err: any) {
    return apiError(err?.message || 'Failed to update profile.', 500);
  }
}
