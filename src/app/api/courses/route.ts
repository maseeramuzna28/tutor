// GET /api/courses — Live VTU 2022 Scheme subjects from Supabase
import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/errors';
import { createAdminClient } from '@/lib/supabase/admin';

export async function GET(_req: NextRequest) {
  try {
    const admin = createAdminClient();
    const { data: subjects, error } = await admin
      .from('subjects')
      .select('id, code, name, short_name, semester, scheme')
      .order('semester', { ascending: true })
      .order('code', { ascending: true });

    if (error) {
      throw new Error(error.message);
    }

    const mapped = (subjects || []).map((s: any) => ({
      id: s.code,
      code: s.code,
      name: `${s.code} — ${s.name}`,
      shortName: s.short_name || s.name,
      semester: s.semester,
      scheme: s.scheme,
      sections: ['A', 'B'],
    }));

    return apiSuccess(mapped);
  } catch (err: any) {
    return apiError(err?.message || 'Failed to fetch subjects.', 500);
  }
}
