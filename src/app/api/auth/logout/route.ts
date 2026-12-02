// POST /api/auth/logout — Clear Supabase Auth session cookies
import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/errors';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export async function POST(req: NextRequest) {
  try {
    const supabase = await createServerSupabaseClient(req);
    await supabase.auth.signOut();
    return apiSuccess({ authenticated: false });
  } catch (err: any) {
    return apiError(err?.message || 'Logout failed.', 500);
  }
}
