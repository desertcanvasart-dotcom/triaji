import { NextRequest, NextResponse } from 'next/server';
import { authenticateAdmin } from '@/lib/auth/api-auth';
import { setFacilityCookie } from '@/lib/auth/session-cookies';
import { FACILITY_HOME, openableFacilities } from '@/lib/auth/facilities';
import { createAdminClient } from '@/lib/supabase/server';
import { getPublicOrigin } from '@/lib/public-origin';

export const dynamic = 'force-dynamic';

/**
 * GET /open/[tenantId] — the doctor portal's links to each of the doctor's
 * facilities. Opens that facility's dashboard; a facility that is not theirs
 * leaves them where they were.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ tenantId: string }> }
) {
  const origin = getPublicOrigin(request);
  const authResult = await authenticateAdmin(request);
  if (authResult instanceof NextResponse) return NextResponse.redirect(`${origin}/login`);

  const { tenantId } = await params;
  const facilities = await openableFacilities(createAdminClient(), authResult.admin.id);
  const facility = facilities.find((f) => f.id === tenantId);
  const role = facility?.role ?? authResult.admin.role;

  const response = NextResponse.redirect(`${origin}${FACILITY_HOME[role] ?? '/dashboard'}`);
  if (facility) setFacilityCookie(response, facility.id);
  return response;
}
