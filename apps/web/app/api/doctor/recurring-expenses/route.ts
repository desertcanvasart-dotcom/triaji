import { NextRequest, NextResponse } from 'next/server';
import { authenticateDoctorAccount, getDoctorServiceClient } from '@/lib/auth/doctor-account';
import { isUuid } from '@/lib/doctor/expenses';
import { MAX_RECURRING, RECURRING_T as T, parseRecurring } from '@/lib/doctor/recurring-expenses';

export const dynamic = 'force-dynamic';

/**
 * Recurring expenses (migration 087): templates that create an expense each
 * period. Doctor only.
 *
 * GET  — the templates, soonest first.
 * POST { title, amount_egp, category?, frequency?, next_run?, vendor_id? }
 */

export async function GET(request: NextRequest) {
  const locale = request.nextUrl.searchParams.get('locale') === 'en' ? 'en' : 'ar';
  try {
    const account = await authenticateDoctorAccount(request, { requireVerified: true });
    if (!account) return NextResponse.json({ error: T.unauthorized[locale] }, { status: 401 });
    if (!account.doctor_id) return NextResponse.json({ items: [] });

    const { data, error } = await getDoctorServiceClient()
      .from('doctor_recurring_expenses')
      .select('id, title, category, amount_egp, vendor_id, frequency, next_run, active, doctor_vendors(name)')
      .eq('doctor_id', account.doctor_id)
      .order('active', { ascending: false })
      .order('next_run', { ascending: true });
    if (error) throw new Error(error.message);

    return NextResponse.json({
      items: ((data ?? []) as Record<string, unknown>[]).map((r) => {
        const v = Array.isArray(r.doctor_vendors) ? r.doctor_vendors[0] : r.doctor_vendors;
        return {
          id: r.id as string,
          title: r.title as string,
          category: r.category as string,
          amount_egp: Number(r.amount_egp),
          vendor_id: (r.vendor_id as string | null) ?? null,
          vendor_name: ((v as { name?: string } | null)?.name as string | undefined) ?? null,
          frequency: r.frequency as string,
          next_run: r.next_run as string,
          active: r.active as boolean,
        };
      }),
    });
  } catch (err) {
    console.error('[recurring-expenses] list failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: T.failed[locale] }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  let locale: 'ar' | 'en' = 'ar';
  try {
    const body = (await request.json()) as Record<string, unknown>;
    locale = body.locale === 'en' ? 'en' : 'ar';
    const account = await authenticateDoctorAccount(request, { requireVerified: true });
    if (!account) return NextResponse.json({ error: T.unauthorized[locale] }, { status: 401 });
    if (!account.doctor_id) return NextResponse.json({ error: T.noProfile[locale] }, { status: 400 });

    const parsed = parseRecurring(body);
    if (!parsed.ok) return NextResponse.json({ error: T[parsed.field][locale] }, { status: 400 });

    const supabase = getDoctorServiceClient();
    let vendorId: string | null = null;
    if (body.vendor_id) {
      const { data: owned } = isUuid(body.vendor_id)
        ? await supabase.from('doctor_vendors').select('id').eq('id', body.vendor_id).eq('doctor_id', account.doctor_id).maybeSingle()
        : { data: null };
      if (!owned) return NextResponse.json({ error: T.vendor[locale] }, { status: 400 });
      vendorId = owned.id as string;
    }
    const { count } = await supabase.from('doctor_recurring_expenses').select('id', { count: 'exact', head: true }).eq('doctor_id', account.doctor_id);
    if ((count ?? 0) >= MAX_RECURRING) return NextResponse.json({ error: T.limit[locale] }, { status: 400 });

    const { data, error } = await supabase
      .from('doctor_recurring_expenses')
      .insert({ doctor_id: account.doctor_id, ...parsed.value, vendor_id: vendorId })
      .select('id')
      .single();
    if (error) throw new Error(error.message);
    return NextResponse.json({ success: true, id: data.id }, { status: 201 });
  } catch (err) {
    console.error('[recurring-expenses] create failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: T.failed[locale] }, { status: 500 });
  }
}
