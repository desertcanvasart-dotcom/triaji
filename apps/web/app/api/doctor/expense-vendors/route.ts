import { NextRequest, NextResponse } from 'next/server';
import { authenticateDoctorAccount, getDoctorServiceClient } from '@/lib/auth/doctor-account';
import { MAX_VENDORS, VENDOR_T, parseVendor, round } from '@/lib/doctor/expense-vendors';

export const dynamic = 'force-dynamic';

/**
 * Suppliers (migration 087): who the practice pays. Doctor only.
 *
 * GET  — every supplier with what was billed, what was paid and what is still
 *        owed (opening balance + unpaid part of their expenses), all time.
 * POST { name, kind?, phone?, email?, opening_balance_egp?, notes? }
 */

export async function GET(request: NextRequest) {
  const locale = request.nextUrl.searchParams.get('locale') === 'en' ? 'en' : 'ar';
  try {
    const account = await authenticateDoctorAccount(request, { requireVerified: true });
    if (!account) return NextResponse.json({ error: VENDOR_T.unauthorized[locale] }, { status: 401 });
    if (!account.doctor_id) return NextResponse.json({ vendors: [], totals: { billed_egp: 0, paid_egp: 0, balance_egp: 0 } });

    const supabase = getDoctorServiceClient();
    const [vendorsRes, expensesRes] = await Promise.all([
      supabase
        .from('doctor_vendors')
        .select('id, name, kind, phone, email, opening_balance_egp, notes')
        .eq('doctor_id', account.doctor_id)
        .order('name', { ascending: true }),
      supabase.from('doctor_expenses').select('vendor_id, amount_egp, paid_egp').eq('doctor_id', account.doctor_id).not('vendor_id', 'is', null).limit(20000),
    ]);
    if (vendorsRes.error) throw new Error(vendorsRes.error.message);
    if (expensesRes.error) throw new Error(expensesRes.error.message);

    const sums = new Map<string, { billed: number; paid: number; count: number }>();
    for (const e of expensesRes.data ?? []) {
      const s = sums.get(e.vendor_id as string) ?? { billed: 0, paid: 0, count: 0 };
      s.billed += Number(e.amount_egp);
      s.paid += Number(e.paid_egp);
      s.count++;
      sums.set(e.vendor_id as string, s);
    }
    const vendors = (vendorsRes.data ?? []).map((v) => {
      const s = sums.get(v.id as string) ?? { billed: 0, paid: 0, count: 0 };
      const opening = Number(v.opening_balance_egp);
      return {
        id: v.id as string,
        name: v.name as string,
        kind: v.kind as string,
        phone: (v.phone as string | null) ?? null,
        email: (v.email as string | null) ?? null,
        notes: (v.notes as string | null) ?? null,
        opening_balance_egp: opening,
        expenses: s.count,
        billed_egp: round(s.billed),
        paid_egp: round(s.paid),
        balance_egp: round(opening + s.billed - s.paid),
      };
    });
    return NextResponse.json({
      vendors,
      totals: {
        billed_egp: round(vendors.reduce((a, v) => a + v.billed_egp + v.opening_balance_egp, 0)),
        paid_egp: round(vendors.reduce((a, v) => a + v.paid_egp, 0)),
        balance_egp: round(vendors.reduce((a, v) => a + v.balance_egp, 0)),
      },
    });
  } catch (err) {
    console.error('[expense-vendors] list failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: VENDOR_T.failed[locale] }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  let locale: 'ar' | 'en' = 'ar';
  try {
    const body = (await request.json()) as Record<string, unknown>;
    locale = body.locale === 'en' ? 'en' : 'ar';
    const account = await authenticateDoctorAccount(request, { requireVerified: true });
    if (!account) return NextResponse.json({ error: VENDOR_T.unauthorized[locale] }, { status: 401 });
    if (!account.doctor_id) return NextResponse.json({ error: VENDOR_T.noProfile[locale] }, { status: 400 });

    const parsed = parseVendor(body);
    if (!parsed.ok) return NextResponse.json({ error: VENDOR_T[parsed.field][locale] }, { status: 400 });

    const supabase = getDoctorServiceClient();
    const { count } = await supabase.from('doctor_vendors').select('id', { count: 'exact', head: true }).eq('doctor_id', account.doctor_id);
    if ((count ?? 0) >= MAX_VENDORS) return NextResponse.json({ error: VENDOR_T.limit[locale] }, { status: 400 });

    const { data, error } = await supabase
      .from('doctor_vendors')
      .insert({ doctor_id: account.doctor_id, ...parsed.value })
      .select('id')
      .single();
    if (error) {
      if (error.code === '23505') return NextResponse.json({ error: VENDOR_T.duplicate[locale] }, { status: 409 });
      throw new Error(error.message);
    }
    return NextResponse.json({ success: true, id: data.id }, { status: 201 });
  } catch (err) {
    console.error('[expense-vendors] create failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: VENDOR_T.failed[locale] }, { status: 500 });
  }
}
