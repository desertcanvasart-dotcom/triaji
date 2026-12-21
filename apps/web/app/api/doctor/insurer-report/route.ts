import { NextRequest, NextResponse } from 'next/server';
import { authenticateDoctorAccount, getDoctorServiceClient } from '@/lib/auth/doctor-account';
import { INS_T, OPEN_STATUSES, buildInsurerReport, insurersTableMissing, loadClaims, num, parseRange } from '@/lib/doctor/insurers';

export const dynamic = 'force-dynamic';

/**
 * GET /api/doctor/insurer-report?from&to — one row per insurer. Doctor only.
 *
 * For claims invoiced in the period: claimed, collected, rejected, still
 * outstanding, collection rate and average days to pay. For every claim open
 * today (any date): aging and overdue. Plus the money each insurer sent
 * during the period.
 */

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const locale = params.get('locale') === 'en' ? 'en' : 'ar';
  try {
    const account = await authenticateDoctorAccount(request, { requireVerified: true });
    if (!account) return NextResponse.json({ error: INS_T.unauthorized[locale] }, { status: 401 });
    const range = parseRange(params);
    if (!range) return NextResponse.json({ error: INS_T.range[locale] }, { status: 400 });

    const empty = { available: true, has_profile: !!account.doctor_id, ...range, ...buildInsurerReport([], [], [], []) };
    if (!account.doctor_id) return NextResponse.json(empty);
    const doctorId = account.doctor_id;
    const supabase = getDoctorServiceClient();

    let all;
    try {
      all = await loadClaims(supabase, doctorId);
    } catch (err) {
      if (insurersTableMissing(err as { code?: string; message?: string })) return NextResponse.json({ ...empty, available: false });
      throw err;
    }
    const [{ data: payments, error: payError }, { data: insurers, error: insError }] = await Promise.all([
      supabase
        .from('doctor_insurer_payments')
        .select('insurer_id, amount_egp')
        .eq('doctor_id', doctorId)
        .gte('payment_date', range.from)
        .lte('payment_date', range.to)
        .limit(5000),
      supabase.from('doctor_insurers').select('id, name').eq('doctor_id', doctorId),
    ]);
    if (payError) throw new Error(payError.message);
    if (insError) throw new Error(insError.message);

    const report = buildInsurerReport(
      all.filter((c) => c.invoice_date >= range.from && c.invoice_date <= range.to),
      all.filter((c) => OPEN_STATUSES.includes(c.status)),
      (payments ?? []).map((p: Record<string, unknown>) => ({ insurer_id: p.insurer_id as string, amount_egp: num(p.amount_egp) })),
      (insurers ?? []) as { id: string; name: string }[],
    );
    return NextResponse.json({ ...empty, ...report });
  } catch (err) {
    console.error('[insurer-report] failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: INS_T.failed[locale] }, { status: 500 });
  }
}
