import { NextRequest, NextResponse } from 'next/server';
import { authenticateAdmin } from '@/lib/auth/api-auth';
import { setFacilityCookie } from '@/lib/auth/session-cookies';
import { FACILITY_HOME, openableFacilities } from '@/lib/auth/facilities';
import { createAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/** GET /api/admin/facilities — the facilities this login can open, and the one open now */
export async function GET(request: NextRequest) {
  const authResult = await authenticateAdmin(request);
  if (authResult instanceof NextResponse) return authResult;

  const facilities = await openableFacilities(createAdminClient(), authResult.admin.id);
  return NextResponse.json({ facilities, current: authResult.admin.tenant_id });
}

/** POST /api/admin/facilities { tenant_id } — work on another one of them in this browser */
export async function POST(request: NextRequest) {
  const authResult = await authenticateAdmin(request);
  if (authResult instanceof NextResponse) return authResult;

  const body = (await request.json().catch(() => null)) as { tenant_id?: unknown } | null;
  const facilities = await openableFacilities(createAdminClient(), authResult.admin.id);
  const facility = facilities.find((f) => f.id === body?.tenant_id);
  if (!facility) {
    return NextResponse.json({ error: 'You cannot open this facility.' }, { status: 403 });
  }

  const response = NextResponse.json({ home: FACILITY_HOME[facility.role] ?? '/dashboard' });
  setFacilityCookie(response, facility.id);
  return response;
}
