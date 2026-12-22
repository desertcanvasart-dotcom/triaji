import { NextRequest, NextResponse } from 'next/server';
import { isUuid } from '@/lib/clinic/claims';
import { bad, insurerAccess, insurerFailure, numOrNull, one, patientName, str } from '@/lib/insurance/insurer';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const a = await insurerAccess(request, 'review');
  if (a instanceof NextResponse) return a;
  const { id } = await params;
  if (!isUuid(id)) return bad('الطلب مش موجود.', 404);
  let query = a.db
    .from('pre_authorization_requests')
    .select(
      'id, procedure_type, procedure_description_ar, procedure_description_en, icd10_code, estimated_cost_egp, clinical_justification_ar, clinical_justification_en, urgency, status, submitted_at, reviewed_at, approved_amount_egp, approval_conditions_ar, denial_reason_ar, denial_code, preauth_reference, valid_from, valid_until, patients(name_ar), doctors(name_ar), tenants!pre_authorization_requests_requesting_tenant_id_fkey(name_ar), patient_insurance_policies(policy_number)',
    )
    .eq('id', id);
  if (a.tenant) query = query.eq('insurer_tenant_id', a.tenant);
  const { data, error } = await query.maybeSingle();
  if (error) return insurerFailure('preauth', error);
  if (!data) return bad('الطلب مش موجود.', 404);
  const { patients, doctors, tenants, patient_insurance_policies: policy, ...rest } = data;
  return NextResponse.json({
    request: {
      ...rest,
      estimated_cost_egp: numOrNull(data.estimated_cost_egp),
      approved_amount_egp: numOrNull(data.approved_amount_egp),
      patient_name: patientName(patients),
      doctor_name: str(one(doctors)?.name_ar),
      requesting_provider: str(one(tenants)?.name_ar),
      policy_number: str(one(policy)?.policy_number),
    },
  });
}
