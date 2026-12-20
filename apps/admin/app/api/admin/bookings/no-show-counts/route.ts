import { NextRequest, NextResponse } from 'next/server';
import { authenticateAdmin, tenantScope } from '@/lib/auth/api-auth';
import { createAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/**
 * POST /api/admin/bookings/no-show-counts  { patient_ids: string[] }
 * How many times each of these patients did not show up at this clinic, so
 * staff can see a repeat no-show before confirming or keeping a booking.
 */
export async function POST(request: NextRequest) {
  const authResult = await authenticateAdmin(request);
  if (authResult instanceof NextResponse) return authResult;

  const body = (await request.json().catch(() => ({}))) as { patient_ids?: unknown };
  const ids = Array.isArray(body.patient_ids)
    ? [...new Set(body.patient_ids.filter((v): v is string => typeof v === 'string'))].slice(0, 200)
    : [];
  if (ids.length === 0) return NextResponse.json({ counts: {} });

  const supabase = createAdminClient();
  let query = supabase.from('bookings').select('patient_id').eq('status', 'no_show').in('patient_id', ids);
  // Tenant staff only see their own clinic's history; platform admins see all.
  const tenant = tenantScope(authResult.admin);
  if (tenant) query = query.eq('tenant_id', tenant);

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const counts: Record<string, number> = {};
  for (const row of data ?? []) {
    const id = row.patient_id as string;
    counts[id] = (counts[id] ?? 0) + 1;
  }
  return NextResponse.json({ counts });
}
