import { NextRequest, NextResponse } from 'next/server';
import { authenticateDoctorAccount, getDoctorServiceClient } from '@/lib/auth/doctor-account';
import { INS_T, cairoToday, daysBetween, insurersTableMissing, isDay, isUuid, num, parseMoney, parseRange, round } from '@/lib/doctor/insurers';

export const dynamic = 'force-dynamic';

/**
 * Money received from insurers (migration 088). Doctor only.
 *
 * GET  ?from&to&insurer — payments in the range, each with how much of it was
 *      split across claims and what is left unallocated.
 * POST { insurer_id, payment_date, amount_egp, reference?, notes?,
 *        allocations: [{ invoice_id, amount_egp }] }
 *      — written in one transaction by record_insurer_payment(), which locks
 *        the claims so nothing is paid twice.
 */

const MAX_ALLOCATIONS = 500;

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const locale = params.get('locale') === 'en' ? 'en' : 'ar';
  try {
    const account = await authenticateDoctorAccount(request, { requireVerified: true });
    if (!account) return NextResponse.json({ error: INS_T.unauthorized[locale] }, { status: 401 });
    const range = parseRange(params);
    if (!range) return NextResponse.json({ error: INS_T.range[locale] }, { status: 400 });

    const empty = { available: true, ...range, items: [], totals: { received_egp: 0, allocated_egp: 0, unallocated_egp: 0 } };
    if (!account.doctor_id) return NextResponse.json(empty);

    const supabase = getDoctorServiceClient();
    let q = supabase
      .from('doctor_insurer_payments')
      .select('id, insurer_id, payment_date, amount_egp, reference, notes, created_by_name, doctor_insurers(name), doctor_insurer_allocations(amount_egp, clinic_invoices(invoice_number))')
      .eq('doctor_id', account.doctor_id)
      .gte('payment_date', range.from)
      .lte('payment_date', range.to);
    const insurer = params.get('insurer');
    if (isUuid(insurer)) q = q.eq('insurer_id', insurer);
    const { data, error } = await q.order('payment_date', { ascending: false }).order('created_at', { ascending: false }).limit(2000);
    if (insurersTableMissing(error)) return NextResponse.json({ ...empty, available: false });
    if (error) throw new Error(error.message);

    const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));
    const items = (data ?? []).map((p: Record<string, unknown>) => {
      const allocs = (p.doctor_insurer_allocations as Record<string, unknown>[] | null) ?? [];
      const allocated = round(allocs.reduce((a, x) => a + num(x.amount_egp), 0));
      const amount = num(p.amount_egp);
      return {
        id: p.id as string,
        insurer_id: p.insurer_id as string,
        insurer_name: one(p.doctor_insurers as { name: string } | null)?.name ?? null,
        payment_date: p.payment_date as string,
        amount_egp: amount,
        allocated_egp: allocated,
        unallocated_egp: round(amount - allocated),
        claims: allocs.length,
        invoice_numbers: allocs.map((x) => one(x.clinic_invoices as { invoice_number: string } | null)?.invoice_number).filter(Boolean),
        reference: (p.reference as string | null) ?? null,
        notes: (p.notes as string | null) ?? null,
        created_by_name: (p.created_by_name as string | null) ?? null,
      };
    });
    const received = round(items.reduce((a: number, i: { amount_egp: number }) => a + i.amount_egp, 0));
    const allocated = round(items.reduce((a: number, i: { allocated_egp: number }) => a + i.allocated_egp, 0));
    return NextResponse.json({ ...empty, items, totals: { received_egp: received, allocated_egp: allocated, unallocated_egp: round(received - allocated) } });
  } catch (err) {
    console.error('[insurer-payments] list failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: INS_T.failed[locale] }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  let locale: 'ar' | 'en' = 'ar';
  try {
    const body = (await request.json()) as Record<string, unknown>;
    locale = body.locale === 'en' ? 'en' : 'ar';
    const account = await authenticateDoctorAccount(request, { requireVerified: true });
    if (!account) return NextResponse.json({ error: INS_T.unauthorized[locale] }, { status: 401 });
    if (!account.doctor_id) return NextResponse.json({ error: INS_T.noProfile[locale] }, { status: 400 });

    if (!isUuid(body.insurer_id)) return NextResponse.json({ error: INS_T.notFound[locale] }, { status: 404 });
    const amount = parseMoney(body.amount_egp);
    if (!Number.isFinite(amount) || amount <= 0) return NextResponse.json({ error: INS_T.amount[locale] }, { status: 400 });
    const today = cairoToday();
    const date = body.payment_date == null || body.payment_date === '' ? today : body.payment_date;
    // Back-dating is fine (a cheque that arrived last month); the future and the distant past are not.
    if (!isDay(date) || date > today || daysBetween(date, today) > 3 * 366) {
      return NextResponse.json({ error: INS_T.date[locale] }, { status: 400 });
    }

    const rawAllocs = Array.isArray(body.allocations) ? body.allocations : [];
    if (rawAllocs.length > MAX_ALLOCATIONS) return NextResponse.json({ error: INS_T.amount[locale] }, { status: 400 });
    const merged = new Map<string, number>();
    for (const raw of rawAllocs) {
      const r = (raw ?? {}) as Record<string, unknown>;
      const value = r.amount_egp === '' || r.amount_egp == null ? 0 : parseMoney(r.amount_egp);
      if (!isUuid(r.invoice_id) || !Number.isFinite(value)) return NextResponse.json({ error: INS_T.amount[locale] }, { status: 400 });
      if (value > 0) merged.set(r.invoice_id, round((merged.get(r.invoice_id) ?? 0) + value));
    }
    const allocations = [...merged.entries()].map(([invoice_id, amount_egp]) => ({ invoice_id, amount_egp }));
    if (allocations.reduce((a, x) => a + x.amount_egp, 0) > amount + 0.001) {
      return NextResponse.json({ error: INS_T.exceedsPayment[locale] }, { status: 400 });
    }

    const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
    const supabase = getDoctorServiceClient();
    const { data, error } = await supabase.rpc('record_insurer_payment', {
      p_doctor_id: account.doctor_id,
      p_insurer_id: body.insurer_id,
      p_date: date,
      p_amount: amount,
      p_reference: text(body.reference, 80),
      p_notes: text(body.notes, 500),
      p_by: account.name_ar ?? null,
      p_allocations: allocations,
    });
    if (error) {
      const m = error.message ?? '';
      if (/insurer_not_found/.test(m)) return NextResponse.json({ error: INS_T.notFound[locale] }, { status: 404 });
      if (/claim_not_found/.test(m)) return NextResponse.json({ error: INS_T.claimNotFound[locale] }, { status: 404 });
      if (/over_allocated/.test(m)) return NextResponse.json({ error: INS_T.overAllocated[locale] }, { status: 400 });
      if (/exceeds_payment/.test(m)) return NextResponse.json({ error: INS_T.exceedsPayment[locale] }, { status: 400 });
      if (insurersTableMissing(error) || error.code === 'PGRST202') return NextResponse.json({ error: INS_T.notReady[locale] }, { status: 503 });
      throw new Error(m);
    }
    return NextResponse.json({ success: true, id: data }, { status: 201 });
  } catch (err) {
    console.error('[insurer-payments] create failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: INS_T.failed[locale] }, { status: 500 });
  }
}
