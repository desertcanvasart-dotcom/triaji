import { NextRequest, NextResponse } from 'next/server';
import { authenticateDoctorAccount, getDoctorServiceClient } from '@/lib/auth/doctor-account';
import { INS_T, cairoToday, insurersTableMissing, isDay, isUuid, parseMoney } from '@/lib/doctor/insurers';

export const dynamic = 'force-dynamic';

/**
 * PATCH /api/doctor/insurer-claims/[id] — one claim (an invoice with an
 * insurance share). Doctor only. Any of:
 *   insurer_id    id | null   — refused while payments are recorded against it
 *   claim_ref     string | null — claim or approval number
 *   submitted_on  'YYYY-MM-DD' | null — when it was sent to the insurer
 *   rejected_egp  number (0 clears) + reject_reason — what the insurer refused
 */

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  let locale: 'ar' | 'en' = 'ar';
  try {
    const { id } = await params;
    const body = (await request.json()) as Record<string, unknown>;
    locale = body.locale === 'en' ? 'en' : 'ar';
    const account = await authenticateDoctorAccount(request, { requireVerified: true });
    if (!account) return NextResponse.json({ error: INS_T.unauthorized[locale] }, { status: 401 });
    if (!account.doctor_id || !isUuid(id)) return NextResponse.json({ error: INS_T.claimNotFound[locale] }, { status: 404 });
    const doctorId = account.doctor_id;

    const supabase = getDoctorServiceClient();
    const { data: claim, error: claimError } = await supabase
      .from('clinic_invoices')
      .select('id, insurer_id')
      .eq('id', id)
      .eq('doctor_id', doctorId)
      .gt('insurance_covered', 0)
      .neq('status', 'cancelled')
      .maybeSingle();
    if (insurersTableMissing(claimError)) return NextResponse.json({ error: INS_T.notReady[locale] }, { status: 503 });
    if (claimError) throw new Error(claimError.message);
    if (!claim) return NextResponse.json({ error: INS_T.claimNotFound[locale] }, { status: 404 });

    const update: Record<string, unknown> = {};

    if ('insurer_id' in body && body.insurer_id !== claim.insurer_id) {
      if (body.insurer_id !== null) {
        if (!isUuid(body.insurer_id)) return NextResponse.json({ error: INS_T.notFound[locale] }, { status: 404 });
        const { data: insurer } = await supabase
          .from('doctor_insurers')
          .select('id')
          .eq('id', body.insurer_id)
          .eq('doctor_id', doctorId)
          .maybeSingle();
        if (!insurer) return NextResponse.json({ error: INS_T.notFound[locale] }, { status: 404 });
      }
      const { count } = await supabase.from('doctor_insurer_allocations').select('id', { count: 'exact', head: true }).eq('invoice_id', id);
      if ((count ?? 0) > 0) return NextResponse.json({ error: INS_T.hasPayments[locale] }, { status: 409 });
      update.insurer_id = body.insurer_id;
      // A claim moved to no insurer can't stay "sent".
      if (body.insurer_id === null) update.insurance_submitted_on = null;
    }

    if ('claim_ref' in body) {
      update.insurance_claim_ref = typeof body.claim_ref === 'string' && body.claim_ref.trim() ? body.claim_ref.trim().slice(0, 60) : null;
    }

    if ('submitted_on' in body && !(update.insurer_id === null)) {
      if (body.submitted_on !== null && (!isDay(body.submitted_on) || body.submitted_on > cairoToday())) {
        return NextResponse.json({ error: INS_T.date[locale] }, { status: 400 });
      }
      update.insurance_submitted_on = body.submitted_on;
    }

    if (Object.keys(update).length > 0) {
      const { error } = await supabase.from('clinic_invoices').update(update).eq('id', id).eq('doctor_id', doctorId);
      if (error) throw new Error(error.message);
    }

    if ('rejected_egp' in body) {
      const amount = body.rejected_egp === '' || body.rejected_egp == null ? 0 : parseMoney(body.rejected_egp);
      if (!Number.isFinite(amount)) return NextResponse.json({ error: INS_T.amount[locale] }, { status: 400 });
      const reason = typeof body.reject_reason === 'string' && body.reject_reason.trim() ? body.reject_reason.trim().slice(0, 300) : null;
      const { error } = await supabase.rpc('set_insurer_rejection', {
        p_doctor_id: doctorId,
        p_invoice_id: id,
        p_amount: amount,
        p_reason: reason,
      });
      if (error) {
        if (/over_rejected/.test(error.message)) return NextResponse.json({ error: INS_T.overRejected[locale] }, { status: 400 });
        if (/claim_not_found/.test(error.message)) return NextResponse.json({ error: INS_T.claimNotFound[locale] }, { status: 404 });
        throw new Error(error.message);
      }
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[insurer-claims] update failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: INS_T.failed[locale] }, { status: 500 });
  }
}
