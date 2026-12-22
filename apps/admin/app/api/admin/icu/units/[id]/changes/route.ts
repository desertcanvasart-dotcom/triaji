import { NextRequest, NextResponse } from 'next/server';
import { authenticateAdmin } from '@/lib/auth/api-auth';
import { canEditUnits } from '@/lib/icu-units';
import { readableDbError } from '@/lib/db-error';
import { createAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/** GET /api/admin/icu/units/[id]/changes — who changed this unit, newest first */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authResult = await authenticateAdmin(request);
  if (authResult instanceof NextResponse) return authResult;
  const { admin } = authResult;
  if (!canEditUnits(admin)) return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });

  let query = createAdminClient()
    .from('icu_unit_changes')
    .select('id, action, before, after, changed_by_name, created_at')
    .eq('icu_unit_id', (await params).id)
    .order('created_at', { ascending: false })
    .limit(50);
  if (admin.role !== 'platform_admin') query = query.eq('tenant_id', admin.tenant_id ?? '');
  const { data, error } = await query;
  if (error) return NextResponse.json({ error: readableDbError(error, 'load the history') }, { status: 500 });
  return NextResponse.json({ changes: data });
}
