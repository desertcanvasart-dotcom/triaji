import { NextRequest, NextResponse } from 'next/server';
import { isUuid } from '@/lib/clinic/claims';
import { bad, insurerAccess, insurerFailure, str } from '@/lib/insurance/insurer';

export const dynamic = 'force-dynamic';

const ERRORS: Record<string, [string, number]> = {
  claim_not_found: ['المطالبة مش موجودة.', 404],
  claim_not_open: ['المطالبة دي اتاخد فيها قرار قبل كده. حدّث الصفحة.', 409],
  bad_amount: ['مبلغ الموافقة الجزئية لازم يكون أكتر من صفر وأقل من المبلغ المطالب.', 400],
};

/**
 * PUT { decision: approved | approved_partial | rejected, approved_amount_egp?, notes_ar?, rejection_reason_ar?, rejection_code? }
 * The database makes the decision in one step and counts it against the policy's yearly limit.
 */
export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const a = await insurerAccess(request, 'review');
  if (a instanceof NextResponse) return a;
  const { admin, tenant, db: supabase } = a;
  const { id } = await params;
  if (!isUuid(id)) return bad('المطالبة مش موجودة.', 404);
  const body = await request.json().catch(() => null);
  if (!['approved', 'approved_partial', 'rejected'].includes(body?.decision)) return bad('اختار القرار.');
  const rejected = body.decision === 'rejected';
  const reason = str(body.rejection_reason_ar);
  if (rejected && !reason) return bad('اكتب سبب الرفض.');
  if (body.decision === 'approved_partial' && typeof body.approved_amount_egp !== 'number') return bad('اكتب المبلغ الموافق عليه.');

  const { error } = await supabase.rpc('decide_insurance_claim', {
    p_tenant_id: tenant,
    p_claim_id: id,
    p_by: admin.id,
    p_decision: body.decision,
    p_amount: body.decision === 'approved_partial' ? body.approved_amount_egp : null,
    p_note: rejected ? reason : str(body.notes_ar),
    p_code: rejected ? str(body.rejection_code, 40) : null,
  });
  if (error) {
    const known = ERRORS[error.message];
    return known ? bad(...known) : insurerFailure('claim decision', error);
  }

  const { data: claim, error: readError } = await supabase
    .from('insurance_claims')
    .select(
      'id, status, claim_number, total_amount_egp, approved_amount_egp, patient_copay_egp, provider_receives_egp, patient_id, provider_tenant_id',
    )
    .eq('id', id)
    .single();
  // The decision is saved; only the message to the provider needs this row.
  if (readError || !claim) return NextResponse.json({ claim: { id, status: body.decision } });

  // Send notification to provider (fire-and-forget).
  // Provider phone lives on tenant_config (clinic_phone), not tenants.
  try {
    const { data: providerConfig } = await supabase
      .from('tenant_config')
      .select('clinic_phone, phone_number')
      .eq('tenant_id', claim.provider_tenant_id)
      .single();

    const providerPhone = providerConfig?.clinic_phone ?? providerConfig?.phone_number;

    const { data: patient } = await supabase
      .from('patients')
      .select('name_ar')
      .eq('id', claim.patient_id)
      .single();

    if (providerPhone && patient) {
      const whatsappUrl = process.env['WEB_APP_URL'] ?? process.env['NEXT_PUBLIC_WEB_URL'];
      if (whatsappUrl) {
        fetch(`${whatsappUrl}/api/internal/insurance-notification`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-internal-secret': process.env['INTERNAL_API_SECRET'] ?? '' },
          body: JSON.stringify({
            type: 'claim_decision',
            phone: providerPhone,
            lang: 'ar',
            data: {
              claimNumber: claim.claim_number,
              patientNameAr: patient.name_ar ?? 'مريض',
              decision: claim.status,
              totalAmountEgp: Number(claim.total_amount_egp),
              approvedAmountEgp: rejected ? undefined : Number(claim.approved_amount_egp),
              patientCopayEgp: rejected ? undefined : Number(claim.patient_copay_egp),
              providerReceivesEgp: rejected ? undefined : Number(claim.provider_receives_egp),
              rejectionReasonAr: rejected ? reason : undefined,
            },
          }),
        }).catch((err) => {
          console.error('[Claim Decision] WhatsApp notification failed:', err);
        });
      }
    }
  } catch (notifErr) {
    console.error('[Claim Decision] Notification error:', notifErr);
  }

  return NextResponse.json({ claim: { id, status: claim.status } });
}
