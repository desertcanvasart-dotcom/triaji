import { NextRequest, NextResponse } from 'next/server';
import { insurerAccess, insurerFailure, num, one, patientName, str } from '@/lib/insurance/insurer';

export const dynamic = 'force-dynamic';

const LIMIT = 200;
/** The tabs of the page. A provider's draft is never shown to the insurer. */
const FILTERS: Record<string, string[]> = {
  open: ['submitted', 'under_review', 'appealed'],
  approved: ['approved', 'approved_partial'],
  paid: ['paid'],
  rejected: ['rejected'],
  all: ['submitted', 'under_review', 'appealed', 'approved', 'approved_partial', 'paid', 'rejected', 'closed'],
};

/** GET ?status= — the claims sent to this insurer, newest first. */
export async function GET(request: NextRequest) {
  const a = await insurerAccess(request, 'review');
  if (a instanceof NextResponse) return a;
  const statuses = FILTERS[request.nextUrl.searchParams.get('status') ?? 'all'] ?? FILTERS.all!;
  let query = a.db
    .from('insurance_claims')
    .select(
      'id, claim_number, claim_type, claimed_amount_egp, status, submitted_at, patients(name_ar), tenants!insurance_claims_provider_tenant_id_fkey(name_ar)',
      { count: 'exact' },
    )
    .in('status', statuses);
  if (a.tenant) query = query.eq('insurer_tenant_id', a.tenant);
  const { data, error, count } = await query.order('submitted_at', { ascending: false, nullsFirst: false }).limit(LIMIT);
  if (error) return insurerFailure('claims list', error);
  return NextResponse.json({
    total: count ?? 0,
    claims: (data ?? []).map((c) => ({
      id: c.id,
      claim_number: c.claim_number,
      claim_type: c.claim_type,
      claimed_amount_egp: num(c.claimed_amount_egp),
      status: c.status,
      submitted_at: c.submitted_at,
      patient_name: patientName(c.patients),
      provider_name: str(one(c.tenants)?.name_ar),
    })),
  });
}
