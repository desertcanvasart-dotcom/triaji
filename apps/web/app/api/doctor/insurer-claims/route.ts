import { NextRequest, NextResponse } from 'next/server';
import { authenticateDoctorAccount, getDoctorServiceClient } from '@/lib/auth/doctor-account';
import {
  INS_T,
  OPEN_STATUSES,
  cairoToday,
  claimTotals,
  insurersTableMissing,
  isClaimStatus,
  isDay,
  isUuid,
  loadClaims,
  parseRange,
  type ClaimStatus,
} from '@/lib/doctor/insurers';

export const dynamic = 'force-dynamic';

/**
 * Insurance claims (migration 088): every invoice with an insurance share.
 * Doctor only.
 *
 * GET   ?scope=open (default) — every claim the insurer still owes, any date
 *       ?scope=period&from&to — claims invoiced in that range
 *       &insurer=<id>|none &status=<claim status> &format=csv
 * PATCH { ids: [...], submitted_on?: 'YYYY-MM-DD' | null, insurer_id?: id }
 *       — mark many claims as sent to the insurer, or give them an insurer.
 *       A claim with payments against it keeps its insurer.
 */

const CSV_HEAD = {
  ar: ['التاريخ', 'رقم الفاتورة', 'المريض', 'شركة التأمين', 'رقم الموافقة', 'تاريخ الإرسال', 'حصة التأمين', 'المحصّل', 'المرفوض', 'المتبقي', 'الحالة', 'عمر المطالبة (يوم)'],
  en: ['Date', 'Invoice', 'Patient', 'Insurer', 'Claim / approval no.', 'Submitted', 'Insurer share (EGP)', 'Collected (EGP)', 'Rejected (EGP)', 'Outstanding (EGP)', 'Status', 'Age (days)'],
};
const STATUS_LABEL: Record<ClaimStatus, { ar: string; en: string }> = {
  unassigned: { ar: 'بدون شركة', en: 'No insurer' },
  pending: { ar: 'لم تُرسل', en: 'Not sent' },
  submitted: { ar: 'مُرسلة', en: 'Submitted' },
  partial: { ar: 'محصّلة جزئياً', en: 'Part paid' },
  paid: { ar: 'محصّلة', en: 'Paid' },
  rejected: { ar: 'مرفوضة', en: 'Rejected' },
};

/** Quotes a CSV cell and stops spreadsheet formulas. */
const cell = (v: unknown) => {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const locale = params.get('locale') === 'en' ? 'en' : 'ar';
  try {
    const account = await authenticateDoctorAccount(request, { requireVerified: true });
    if (!account) return NextResponse.json({ error: INS_T.unauthorized[locale] }, { status: 401 });

    const scope = params.get('scope') === 'period' ? 'period' : 'open';
    const range = scope === 'period' ? parseRange(params) : null;
    if (scope === 'period' && !range) return NextResponse.json({ error: INS_T.range[locale] }, { status: 400 });

    const insurer = params.get('insurer');
    const insurerId = insurer === 'none' || isUuid(insurer) ? insurer : undefined;
    const status = params.get('status');

    const empty = { available: true, has_profile: !!account.doctor_id, scope, from: range?.from ?? null, to: range?.to ?? null, items: [], totals: claimTotals([]) };
    if (!account.doctor_id) return NextResponse.json(empty);

    const supabase = getDoctorServiceClient();
    let claims;
    try {
      claims = await loadClaims(supabase, account.doctor_id, { from: range?.from, to: range?.to, insurerId: insurerId ?? undefined });
    } catch (err) {
      if (insurersTableMissing(err as { code?: string; message?: string })) return NextResponse.json({ ...empty, available: false });
      throw err;
    }
    if (scope === 'open') claims = claims.filter((c) => OPEN_STATUSES.includes(c.status));
    if (isClaimStatus(status)) claims = claims.filter((c) => c.status === status);
    else if (status === 'overdue') claims = claims.filter((c) => c.overdue);

    if (params.get('format') === 'csv') {
      const lines = [CSV_HEAD[locale].map(cell).join(',')];
      for (const c of claims) {
        lines.push(
          [
            c.invoice_date,
            c.invoice_number,
            c.patient_name,
            c.insurer_name ?? '',
            c.claim_ref ?? '',
            c.submitted_on ?? '',
            c.covered.toFixed(2),
            c.paid.toFixed(2),
            c.rejected.toFixed(2),
            c.outstanding.toFixed(2),
            STATUS_LABEL[c.status][locale],
            c.age_days,
          ]
            .map(cell)
            .join(','),
        );
      }
      const name = scope === 'period' ? `insurance-claims-${range!.from}-to-${range!.to}.csv` : `insurance-claims-open-${cairoToday()}.csv`;
      return new NextResponse(`\uFEFF${lines.join('\r\n')}\r\n`, {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${name}"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    return NextResponse.json({ ...empty, items: claims, totals: claimTotals(claims) });
  } catch (err) {
    console.error('[insurer-claims] list failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: INS_T.failed[locale] }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  let locale: 'ar' | 'en' = 'ar';
  try {
    const body = (await request.json()) as Record<string, unknown>;
    locale = body.locale === 'en' ? 'en' : 'ar';
    const account = await authenticateDoctorAccount(request, { requireVerified: true });
    if (!account) return NextResponse.json({ error: INS_T.unauthorized[locale] }, { status: 401 });
    if (!account.doctor_id) return NextResponse.json({ error: INS_T.noProfile[locale] }, { status: 400 });

    const ids = Array.isArray(body.ids) ? [...new Set(body.ids.filter(isUuid))].slice(0, 500) : [];
    if (ids.length === 0) return NextResponse.json({ error: INS_T.noIds[locale] }, { status: 400 });

    const update: Record<string, unknown> = {};
    if ('submitted_on' in body) {
      if (body.submitted_on !== null && !isDay(body.submitted_on)) return NextResponse.json({ error: INS_T.date[locale] }, { status: 400 });
      if (typeof body.submitted_on === 'string' && body.submitted_on > cairoToday()) return NextResponse.json({ error: INS_T.date[locale] }, { status: 400 });
      update.insurance_submitted_on = body.submitted_on;
    }

    const supabase = getDoctorServiceClient();
    let targets = ids;
    if ('insurer_id' in body) {
      if (!isUuid(body.insurer_id)) return NextResponse.json({ error: INS_T.notFound[locale] }, { status: 404 });
      const { data: insurer } = await supabase
        .from('doctor_insurers')
        .select('id')
        .eq('id', body.insurer_id)
        .eq('doctor_id', account.doctor_id)
        .maybeSingle();
      if (!insurer) return NextResponse.json({ error: INS_T.notFound[locale] }, { status: 404 });
      update.insurer_id = body.insurer_id;
      // Claims with payments keep the insurer that paid them.
      const { data: paid } = await supabase.from('doctor_insurer_allocations').select('invoice_id').in('invoice_id', ids);
      const locked = new Set((paid ?? []).map((p: { invoice_id: string }) => p.invoice_id));
      targets = ids.filter((id) => !locked.has(id));
    }
    if (Object.keys(update).length === 0) return NextResponse.json({ error: INS_T.noIds[locale] }, { status: 400 });
    if (targets.length === 0) return NextResponse.json({ success: true, updated: 0, skipped: ids.length });

    let q = supabase
      .from('clinic_invoices')
      .update(update)
      .in('id', targets)
      .eq('doctor_id', account.doctor_id)
      .gt('insurance_covered', 0)
      .neq('status', 'cancelled');
    // Only a claim with an insurer can be sent to one.
    if (update.insurance_submitted_on && !update.insurer_id) q = q.not('insurer_id', 'is', null);
    const { data, error } = await q.select('id');
    if (insurersTableMissing(error)) return NextResponse.json({ error: INS_T.notReady[locale] }, { status: 503 });
    if (error) throw new Error(error.message);
    const updated = (data ?? []).length;
    return NextResponse.json({ success: true, updated, skipped: ids.length - updated });
  } catch (err) {
    console.error('[insurer-claims] bulk update failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: INS_T.failed[locale] }, { status: 500 });
  }
}
