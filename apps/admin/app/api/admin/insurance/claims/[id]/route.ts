import { NextRequest, NextResponse } from 'next/server';
import { isUuid } from '@/lib/clinic/claims';
import { bad, insurerAccess, insurerFailure, num, numOrNull, one, patientName, str, type Row } from '@/lib/insurance/insurer';

export const dynamic = 'force-dynamic';

/** One claim, with the patient's policy so the reviewer sees what is left of the limit. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const a = await insurerAccess(request, 'review');
  if (a instanceof NextResponse) return a;
  const { id } = await params;
  if (!isUuid(id)) return bad('المطالبة مش موجودة.', 404);
  let query = a.db
    .from('insurance_claims')
    .select(
      'id, claim_number, claim_type, total_amount_egp, claimed_amount_egp, approved_amount_egp, patient_copay_egp, line_items, status, submitted_at, reviewed_at, rejection_reason_ar, rejection_code, partial_approval_notes_ar, appeal_reason_ar, patients(name_ar), doctors(name_ar), tenants!insurance_claims_provider_tenant_id_fkey(name_ar), patient_insurance_policies(policy_number, annual_limit_egp, remaining_limit_egp, coverage_end), pre_authorization_requests(preauth_reference), remittance_records(remittance_number, paid_at)',
    )
    .eq('id', id)
    .neq('status', 'draft');
  if (a.tenant) query = query.eq('insurer_tenant_id', a.tenant);
  const { data: c, error } = await query.maybeSingle();
  if (error) return insurerFailure('claim', error);
  if (!c) return bad('المطالبة مش موجودة.', 404);
  const policy = one(c.patient_insurance_policies);
  const payment = one(c.remittance_records);
  const items = Array.isArray(c.line_items) ? (c.line_items as Row[]) : [];
  return NextResponse.json({
    claim: {
      id: c.id,
      claim_number: c.claim_number,
      claim_type: c.claim_type,
      status: c.status,
      submitted_at: c.submitted_at,
      reviewed_at: c.reviewed_at,
      patient_name: patientName(c.patients),
      provider_name: str(one(c.tenants)?.name_ar),
      doctor_name: str(one(c.doctors)?.name_ar),
      policy_number: str(policy?.policy_number),
      // Without a yearly limit the stored "remaining" is just minus what was used.
      remaining_limit_egp: policy?.annual_limit_egp == null ? null : num(policy.remaining_limit_egp),
      coverage_end: str(policy?.coverage_end),
      preauth_reference: str(one(c.pre_authorization_requests)?.preauth_reference),
      total_amount_egp: num(c.total_amount_egp),
      claimed_amount_egp: num(c.claimed_amount_egp),
      approved_amount_egp: numOrNull(c.approved_amount_egp),
      patient_copay_egp: numOrNull(c.patient_copay_egp),
      notes_ar: c.partial_approval_notes_ar,
      rejection_reason_ar: c.rejection_reason_ar,
      rejection_code: c.rejection_code,
      appeal_reason_ar: c.appeal_reason_ar,
      remittance_number: str(payment?.remittance_number),
      paid_at: str(payment?.paid_at),
      // Written by the provider's system, so nothing in it is taken for granted.
      line_items: items.map((i) => ({
        description: str(i?.description_ar, 300) ?? '—',
        icd10: str(i?.icd10Code, 20),
        quantity: num(i?.quantity) || 1,
        unit_price: num(i?.unitPrice),
        claimed: num(i?.claimedAmount),
      })),
    },
  });
}
