// POST /api/auth/login — Real Supabase Auth password verification & portal role check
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

    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    const portalRole =
      body?.portalRole === 'faculty' || body?.portalRole === 'student'
        ? body.portalRole
        : undefined;

    if (!email || !password) {
      return apiError('Email and password are required.', 400);
    }

    const supabase = await createServerSupabaseClient(req);
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error || !data?.user) {
      console.warn('[Login] signInWithPassword failed for', email, ':', error?.message);
      return apiError('Invalid email or password.', 401);
    }

    const admin = createAdminClient();
    let { data: profile } = await admin
      .from('users')
      .select('*')
      .eq('id', data.user.id)
      .maybeSingle();

    if (!profile) {
      const metaRole =
        data.user.app_metadata?.role === 'faculty' ||
        (portalRole === 'faculty' && isAllowedFacultyEmail(email))
          ? 'faculty'
          : 'student';
      const aliasPrefix = metaRole === 'faculty' ? 'Faculty' : 'Student';
      const aliasTag = data.user.id.replace(/-/g, '').slice(0, 4).toUpperCase();
      const { data: created } = await admin
        .from('users')
        .upsert(
          {
            id: data.user.id,
            display_name:
              data.user.user_metadata?.display_name || email.split('@')[0] || 'TUTO Scholar',
            username: `${email.split('@')[0].replace(/[^a-z0-9_]/gi, '')}_${data.user.id.slice(0, 4)}`,
            role: metaRole,
            college: data.user.user_metadata?.college || 'VTU Affiliated Institution',
            branch: data.user.user_metadata?.branch || 'CSE',
            semester: Number(data.user.user_metadata?.semester) || 5,
            usn: data.user.user_metadata?.usn || null,
            anonymous_alias: `${aliasPrefix} #${aliasTag}`,
            points: 0,
            streak: 0,
          },
          { onConflict: 'id' }
        )
        .select('*')
        .single();
      profile = created;
    }

    const actualRole = profile?.role === 'faculty' ? 'faculty' : 'student';

    // Prevent logging into the wrong portal (local scope only so other devices stay signed in)
    if (portalRole && actualRole !== portalRole) {
      await supabase.auth.signOut({ scope: 'local' });
      return apiError(
        `This account is registered as ${actualRole}. Please switch to the ${
          actualRole === 'faculty' ? 'Faculty' : 'Student'
        } Login tab.`,
        403
      );
    }

    return apiSuccess({
      connected: true,
      authenticated: true,
      user: {
        ...(profile || {}),
        id: data.user.id,
        email: data.user.email,
        role: actualRole,
        display_name: profile?.display_name || data.user.user_metadata?.display_name || email.split('@')[0],
      },
    });
  } catch (err: any) {
    console.error('[Login] Error:', err);
    return apiError(err?.message || 'Login failed.', 500);
  }
}
