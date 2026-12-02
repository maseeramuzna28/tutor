// POST /api/auth/signup — Real Supabase Auth registration with Faculty Email Gate
import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/errors';
import { createAdminClient } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { isAllowedFacultyEmail } from '@/lib/auth';

export async function POST(req: NextRequest) {
  try {
    let body: any;
    try {
      body = await req.json();
    } catch {
      return apiError('Invalid JSON request body.', 400);
    }

    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    const role = body?.role === 'faculty' ? 'faculty' : 'student';
    const college =
      typeof body?.college === 'string' && body.college.trim()
        ? body.college.trim()
        : 'VTU Affiliated Institution';
    const branch = body?.branch === 'CSE-AIML' ? 'CSE-AIML' : 'CSE';
    const semester = Math.min(8, Math.max(1, Number(body?.semester) || 5));
    const usn = typeof body?.usn === 'string' ? body.usn.trim().toUpperCase() : '';
    const usernameRaw = typeof body?.username === 'string' ? body.username.trim() : '';

    if (!name || name.length < 2) {
      return apiError('Please enter your full name (at least 2 characters).', 400);
    }
    if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
      return apiError('Please enter a valid email address.', 400);
    }
    if (!password || password.length < 8) {
      return apiError('Password must be at least 8 characters.', 400);
    }

    // Strict server-side Faculty Email verification
    if (role === 'faculty' && !isAllowedFacultyEmail(email)) {
      return apiError(
        'Faculty registration is restricted to authorized institutional faculty emails. Please use your faculty email or sign up as a Student.',
        403
      );
    }

    const admin = createAdminClient();
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      app_metadata: { role },
      user_metadata: {
        display_name: name,
        college,
        branch,
        semester,
        usn: role === 'student' ? usn : null,
      },
    });

    if (createErr || !created?.user) {
      const msg = createErr?.message || 'Unable to create account.';
      if (/already registered|already exists|duplicate/i.test(msg)) {
        return apiError('An account with this email already exists. Please sign in instead.', 409);
      }
      return apiError(msg, 400);
    }

    const userId = created.user.id;
    const shortTag = userId.replace(/-/g, '').slice(0, 4).toUpperCase();
    const anonymousAlias = role === 'faculty' ? `Faculty #${shortTag}` : `Student #${shortTag}`;
    const username =
      usernameRaw.replace(/[^a-z0-9_]/gi, '') ||
      `${email.split('@')[0].replace(/[^a-z0-9_]/gi, '')}_${shortTag.toLowerCase()}`;

    const profileRow = {
      id: userId,
      display_name: name,
      username,
      usn: role === 'student' && usn ? usn : null,
      role,
      college,
      branch,
      semester,
      anonymous_alias: anonymousAlias,
      points: 0,
      streak: 0,
    };

    const { error: upsertErr } = await admin
      .from('users')
      .upsert(profileRow, { onConflict: 'id' });

    if (upsertErr) {
      console.warn('[Signup] Profile upsert notice:', upsertErr.message);
    }

    // Establish real Supabase SSR session cookie
    const supabase = await createServerSupabaseClient(req);
    const { error: signInErr } = await supabase.auth.signInWithPassword({ email, password });
    if (signInErr) {
      return apiError('Account created, but auto sign-in failed: ' + signInErr.message, 500);
    }

    return apiSuccess(
      {
        connected: true,
        authenticated: true,
        user: { ...profileRow, email },
      },
      201
    );
  } catch (err: any) {
    console.error('[Signup] Error:', err);
    return apiError(err?.message || 'Signup failed.', 500);
  }
}
