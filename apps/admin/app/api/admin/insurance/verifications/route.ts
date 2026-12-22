import { NextRequest, NextResponse } from 'next/server';
import { insurerAccess, insurerFailure, patientName } from '@/lib/insurance/insurer';

export const dynamic = 'force-dynamic';

const LIMIT = 200;

/** Insurance cards waiting to be checked, oldest first. */
export async function GET(request: NextRequest) {
  const a = await insurerAccess(request, 'review');
  if (a instanceof NextResponse) return a;
  let query = a.db
    .from('patient_insurance_policies')
    .select('id, policy_number, card_number, card_image_url, member_name_ar, employer_ar, updated_at, patients(name_ar)', { count: 'exact' })
    .eq('status', 'pending_verification')
    .eq('is_active', true);
  if (a.tenant) query = query.eq('insurer_tenant_id', a.tenant);
  const { data, error, count } = await query.order('updated_at', { ascending: true }).limit(LIMIT);
  if (error) return insurerFailure('verifications', error);
  return NextResponse.json({
    total: count ?? 0,
    policies: (data ?? []).map((p) => ({
      id: p.id,
      patient_name: patientName(p.patients),
      member_name: p.member_name_ar,
      employer: p.employer_ar,
      policy_number: p.policy_number,
      card_number: p.card_number,
      // The patient types this address, so only a plain web link is passed on.
      card_image_url: typeof p.card_image_url === 'string' && /^https:\/\//i.test(p.card_image_url) ? p.card_image_url : null,
      submitted_at: p.updated_at,
    })),
  });
}
