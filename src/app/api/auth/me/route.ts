// GET /api/auth/me — Current authenticated user session & private profile
import { NextRequest } from 'next/server';
import { apiSuccess } from '@/lib/errors';
import { getAuthContext } from '@/lib/auth';

export async function GET(req: NextRequest) {
  const auth = await getAuthContext(req);
  if (!auth) {
    return apiSuccess({ authenticated: false, user: null });
  }
  return apiSuccess({
    authenticated: true,
    user: {
      ...auth.profile,
      email: auth.user.email,
    },
  });
}
