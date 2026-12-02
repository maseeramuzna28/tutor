// Unified Authentication and Role Verification Helper for TUTO
import { NextRequest } from 'next/server';
import { createServerSupabaseClient } from './supabase/server';
import { createAdminClient } from './supabase/admin';
import { UserProfile, UserRole } from './types/database';

export interface AuthContext {
  user: {
    id: string;
    email?: string;
  };
  profile: UserProfile;
}

/**
 * Checks whether an email address is authorized to register/access the Faculty portal.
 * Driven by FACULTY_EMAILS (comma-separated exact emails) and
 * FACULTY_EMAIL_DOMAINS (comma-separated @domains).
 */
export function isAllowedFacultyEmail(email: string): boolean {
  const clean = email.trim().toLowerCase();
  if (!clean || !clean.includes('@')) return false;

  const exactList = (process.env.FACULTY_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (exactList.includes(clean)) return true;

  const domainList = (process.env.FACULTY_EMAIL_DOMAINS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .map((d) => (d.startsWith('@') ? d : `@${d}`));

  return domainList.some((domain) => clean.endsWith(domain));
}

export async function getAuthContext(req: NextRequest): Promise<AuthContext | null> {
  // 1. Verify authenticated user via Supabase Auth session (cookie or Bearer token)
  try {
    const supabase = await createServerSupabaseClient(req);
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (user && !error) {
      const admin = createAdminClient();
      let { data: profile } = await admin
        .from('users')
        .select('*')
        .eq('id', user.id)
        .single();

      if (!profile) {
        const metaRole = user.app_metadata?.role === 'faculty' && isAllowedFacultyEmail(user.email || '')
          ? 'faculty'
          : 'student';
        const defaultName =
          user.user_metadata?.display_name || user.email?.split('@')[0] || 'TUTO Scholar';
        const defaultCollege =
          user.user_metadata?.college || 'VTU Affiliated Institution';
        const aliasPrefix = metaRole === 'faculty' ? 'Faculty' : 'Student';
        const anonymousAlias = `${aliasPrefix} #${user.id.replace(/-/g, '').slice(0, 4).toUpperCase()}`;

        const { data: newProfile } = await admin
          .from('users')
          .insert({
            id: user.id,
            display_name: defaultName,
            username: `${(user.email?.split('@')[0] || 'user').replace(/[^a-z0-9_]/gi, '')}_${user.id.slice(0, 4)}`,
            role: metaRole,
            college: defaultCollege,
            branch: user.user_metadata?.branch || 'CSE',
            semester: Number(user.user_metadata?.semester) || 5,
            usn: user.user_metadata?.usn || null,
            anonymous_alias: anonymousAlias,
            points: 0,
          })
          .select()
          .single();

        profile = newProfile;
      }

      if (profile) {
        return {
          user: { id: user.id, email: user.email },
          profile,
        };
      }
    }
  } catch {
    // Supabase session lookup failed; fall through to test/dev header check
  }

  // 2. Demo identity header is strictly disabled in production and used only in automated tests/dev
  const devUserId =
    process.env.NODE_ENV === 'production' ? null : req.headers.get('x-user-id');
  if (devUserId) {
    try {
      const admin = createAdminClient();
      const { data: profile } = await admin
        .from('users')
        .select('*')
        .eq('id', devUserId)
        .single();

      if (profile) {
        return {
          user: {
            id: profile.id,
            email: `${(profile.display_name || 'user').toLowerCase().replace(/\s+/g, '')}@demo.tuto`,
          },
          profile,
        };
      }
    } catch {
      // Ignore
    }
  }

  return null;
}

export async function requireRole(
  req: NextRequest,
  role?: UserRole
): Promise<{ auth: AuthContext } | { errorResponse: Response }> {
  const auth = await getAuthContext(req);
  if (!auth) {
    return {
      errorResponse: Response.json(
        { error: 'Authentication required. Please sign in.' },
        { status: 401 }
      ),
    };
  }
  if (role && auth.profile.role !== role) {
    return {
      errorResponse: Response.json(
        { error: `Access denied. ${role} privileges are required.` },
        { status: 403 }
      ),
    };
  }
  return { auth };
}
