import { NextRequest, NextResponse } from 'next/server';
import { claimsAccess, claimsFailure } from '@/lib/clinic/claims';
import { listClinicInsurers, saveClinicInsurer } from '@/lib/clinic/insurers';

export const dynamic = 'force-dynamic';

/** GET /api/admin/invoices/claims/insurers — the clinic's insurance companies and what each still owes. */
export async function GET(request: NextRequest) {
  const access = await claimsAccess(request);
  if (access instanceof NextResponse) return access;
  try {
    return NextResponse.json(await listClinicInsurers(access.supabase, access.tenantId));
  } catch (err) {
    return claimsFailure('insurers list', err);
  }
}

/**
 * POST /api/admin/invoices/claims/insurers — add a company, or change one.
 * { was?, name, coverage_pct?, payment_terms_days?, discount_pct?,
 *   prices?: { [visit_type_id]: price | '' }, phone?, notes?, active? }
 * `was` is the company's name before the change; without it a new one is added.
 * The company is written to every doctor of the clinic.
 */
export async function POST(request: NextRequest) {
  const access = await claimsAccess(request);
  if (access instanceof NextResponse) return access;
  try {
    const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
    const result = await saveClinicInsurer(access.supabase, access.tenantId, body);
    if ('error' in result) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json(result);
  } catch (err) {
    return claimsFailure('insurer save', err);
  }
}
