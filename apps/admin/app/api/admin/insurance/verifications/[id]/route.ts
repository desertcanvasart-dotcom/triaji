import { NextRequest, NextResponse } from 'next/server';
import { isUuid } from '@/lib/clinic/claims';
import { bad, insurerAccess, insurerFailure, isDate } from '@/lib/insurance/insurer';

export const dynamic = 'force-dynamic';

const amount = (v: unknown, max: number) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max;

/** PUT { status: active | expired | suspended, annual_limit_egp?, copay_pct?, coverage_end? } — what is left out stays as it is. */
export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const a = await insurerAccess(request, 'review');
  if (a instanceof NextResponse) return a;
  const { admin, tenant, db: supabase } = a;
  const { id } = await params;
  if (!isUuid(id)) return bad('البوليصة مش موجودة.', 404);
  const body = await request.json().catch(() => null);
  if (!['active', 'expired', 'suspended'].includes(body?.status)) return bad('اختار الحالة.');
  if (body.annual_limit_egp != null && !(amount(body.annual_limit_egp, 100_000_000) && body.annual_limit_egp > 0)) return bad('الحد السنوي غير صحيح.');
  if (body.copay_pct != null && !amount(body.copay_pct, 100)) return bad('نسبة التحمل من 0 لـ 100.');
  if (body.coverage_end != null && !isDate(body.coverage_end)) return bad('التاريخ غير صحيح.');

  const now = new Date().toISOString();
  let query = supabase
    .from('patient_insurance_policies')
    .update({
      status: body.status,
      last_verified_at: now,
      verified_by: admin.id,
      updated_at: now,
      ...(body.annual_limit_egp != null && { annual_limit_egp: body.annual_limit_egp }),
      ...(body.copay_pct != null && { copay_pct: body.copay_pct }),
      ...(body.coverage_end != null && { coverage_end: body.coverage_end }),
    })
    .eq('id', id)
    .eq('status', 'pending_verification');
  if (tenant) query = query.eq('insurer_tenant_id', tenant);
  const { data: existing, error } = await query.select('id, status, patient_id, insurer_code, policy_number').maybeSingle();
  if (error) return insurerFailure('verification', error);
  if (!existing) return bad('البوليصة دي مش موجودة أو اتراجعت قبل كده. حدّث الصفحة.', 409);

  // Send WhatsApp notification to patient (fire-and-forget)
  try {
    const { data: patient } = await supabase
      .from('patients')
      .select('phone_number, patient_profiles(preferred_language)')
      .eq('id', existing.patient_id)
      .single();

    const { data: insurer } = await supabase
      .from('insurance_providers')
      .select('name_ar, name_en')
      .eq('code', existing.insurer_code)
      .single();

    if (patient?.phone_number && insurer) {
      const patientLang =
        (patient.patient_profiles as { preferred_language: string | null }[] | null)?.[0]
          ?.preferred_language ?? 'ar';
      // Dynamic import to avoid cross-app dependency issues
      const whatsappUrl = process.env['WEB_APP_URL'] ?? process.env['NEXT_PUBLIC_WEB_URL'];
      if (whatsappUrl) {
        fetch(`${whatsappUrl}/api/internal/insurance-notification`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-internal-secret': process.env['INTERNAL_API_SECRET'] ?? '' },
          body: JSON.stringify({
            type: 'policy_verified',
            phone: patient.phone_number,
            lang: patientLang,
            data: {
              insurerNameAr: insurer.name_ar,
              insurerNameEn: insurer.name_en,
              policyNumber: existing.policy_number,
              status: body.status,
              annualLimitEgp: body.annual_limit_egp,
              copayPct: body.copay_pct,
              coverageEnd: body.coverage_end,
            },
          }),
        }).catch((err) => {
          console.error('[Verification] WhatsApp notification failed:', err);
        });
      }
    }
  } catch (notifErr) {
    console.error('[Verification] Notification error:', notifErr);
  }

  return NextResponse.json({ policy: { id, status: existing.status } });
}
