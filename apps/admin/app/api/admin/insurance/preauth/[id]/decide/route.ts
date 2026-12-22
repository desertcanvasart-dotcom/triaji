import { NextRequest, NextResponse } from 'next/server';
import { isUuid } from '@/lib/clinic/claims';
import { clinicToday } from '@/lib/clinic/today';
import { OPEN_PREAUTH, bad, insurerAccess, insurerFailure, isDate, str } from '@/lib/insurance/insurer';

export const dynamic = 'force-dynamic';

/**
 * PUT { decision: approved | approved_partial | denied, approved_amount_egp?, approval_conditions_ar?,
 *       preauth_reference?, valid_from?, valid_until?, denial_reason_ar?, denial_code? }
 */
export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const a = await insurerAccess(request, 'review');
  if (a instanceof NextResponse) return a;
  const { admin, tenant, db: supabase } = a;
  const { id } = await params;
  if (!isUuid(id)) return bad('الطلب مش موجود.', 404);
  const body = await request.json().catch(() => null);
  if (!['approved', 'approved_partial', 'denied'].includes(body?.decision)) return bad('اختار القرار.');

  const denied = body.decision === 'denied';
  const reason = str(body.denial_reason_ar);
  const amount = body.approved_amount_egp ?? null;
  const from = body.valid_from ?? clinicToday();
  const until = body.valid_until ?? null;
  if (denied && !reason) return bad('اكتب سبب الرفض.');
  if (!denied) {
    if (amount !== null && !(typeof amount === 'number' && amount > 0 && amount <= 10_000_000)) return bad('المبلغ غير صحيح.');
    if (body.decision === 'approved_partial' && amount === null) return bad('اكتب المبلغ الموافق عليه.');
    if (!isDate(from) || (until !== null && !isDate(until))) return bad('التاريخ غير صحيح.');
    if (until !== null && until < from) return bad('تاريخ الانتهاء لازم يكون بعد تاريخ البداية.');
  }

  let query = supabase
    .from('pre_authorization_requests')
    .select('id, status, patient_id, estimated_cost_egp, procedure_description_ar, procedure_description_en')
    .eq('id', id);
  if (tenant) query = query.eq('insurer_tenant_id', tenant);
  const { data: existing, error: fetchError } = await query.maybeSingle();
  if (fetchError) return insurerFailure('preauth decision', fetchError);
  if (!existing) return bad('الطلب مش موجود.', 404);
  const approvedAmount = denied ? null : (amount ?? existing.estimated_cost_egp);

  const now = new Date().toISOString();
  // Only a request still waiting: of two people deciding at once, one is told.
  const { data: preauth, error } = await supabase
    .from('pre_authorization_requests')
    .update({
      status: body.decision,
      reviewed_at: now,
      reviewed_by: admin.id,
      updated_at: now,
      approved_amount_egp: approvedAmount,
      approval_conditions_ar: denied ? null : str(body.approval_conditions_ar),
      preauth_reference: denied ? null : str(body.preauth_reference, 60),
      valid_from: denied ? null : from,
      valid_until: denied ? null : until,
      denial_reason_ar: denied ? reason : null,
      denial_code: denied ? str(body.denial_code, 40) : null,
    })
    .eq('id', id)
    .in('status', OPEN_PREAUTH)
    .select('id, status')
    .maybeSingle();
  if (error) return insurerFailure('preauth decision', error);
  if (!preauth) return bad('الطلب ده اتاخد فيه قرار قبل كده. حدّث الصفحة.', 409);

  // Send WhatsApp notification to patient (fire-and-forget)
  try {
    const { data: patient } = await supabase
      .from('patients')
      .select('phone_number, patient_profiles(preferred_language)')
      .eq('id', existing.patient_id)
      .single();

    if (patient?.phone_number) {
      const patientLang =
        (patient.patient_profiles as { preferred_language: string | null }[] | null)?.[0]
          ?.preferred_language ?? 'ar';
      const whatsappUrl = process.env['WEB_APP_URL'] ?? process.env['NEXT_PUBLIC_WEB_URL'];
      if (whatsappUrl) {
        fetch(`${whatsappUrl}/api/internal/insurance-notification`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-internal-secret': process.env['INTERNAL_API_SECRET'] ?? '' },
          body: JSON.stringify({
            type: 'preauth_decision',
            phone: patient.phone_number,
            lang: patientLang,
            data: {
              procedureDescriptionAr: existing.procedure_description_ar,
              procedureDescriptionEn: existing.procedure_description_en,
              decision: body.decision,
              approvedAmountEgp: approvedAmount,
              denialReasonAr: denied ? reason : undefined,
              approvalConditionsAr: denied ? undefined : str(body.approval_conditions_ar),
              validUntil: denied ? undefined : until,
            },
          }),
        }).catch((err) => {
          console.error('[PreAuth Decision] WhatsApp notification failed:', err);
        });
      }
    }
  } catch (notifErr) {
    console.error('[PreAuth Decision] Notification error:', notifErr);
  }

  return NextResponse.json({ preauth });
}
