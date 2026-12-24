import { NextRequest, NextResponse } from 'next/server';
import { authenticateDoctorWorkspace, getDoctorServiceClient } from '@/lib/auth/doctor-account';
import { INS_T, MAX_INSURERS, contractMissing, insurersTableMissing, withoutContract, loadAgreedPrices, loadClaims, num, parseInsurer, round, saveAgreedPrices } from '@/lib/doctor/insurers';

export const dynamic = 'force-dynamic';

/**
 * The doctor's insurers (migration 088).
 *
 * GET  — the list. Open to assistants too, so the front desk can pick the
 *        insurer on an invoice; only the doctor gets what each insurer owes.
 *        ?active=1 leaves out switched-off insurers.
 * POST { name, provider_code?, coverage_pct?, payment_terms_days?, discount_pct?,
 *        prices?: { [visit_type_id]: price }, phone?, email?, notes? } — doctor only.
 */

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const locale = params.get('locale') === 'en' ? 'en' : 'ar';
  try {
    const account = await authenticateDoctorWorkspace(request);
    if (!account) return NextResponse.json({ error: INS_T.unauthorized[locale] }, { status: 401 });
    if (!account.doctor_id) return NextResponse.json({ available: true, insurers: [], providers: [] });
    const isDoctor = account.actor.role === 'doctor';

    const supabase = getDoctorServiceClient();
    const list = (columns: string) => {
      let q = supabase.from('doctor_insurers').select(columns).eq('doctor_id', account.doctor_id);
      if (params.get('active') === '1') q = q.eq('active', true);
      return q.order('active', { ascending: false }).order('name', { ascending: true });
    };
    const COLUMNS = 'id, name, provider_code, coverage_pct, payment_terms_days, phone, email, notes, active';
    const [first, { data: providers }] = await Promise.all([
      list(`${COLUMNS}, discount_pct`),
      supabase.from('insurance_providers').select('code, name_ar, name_en, type').eq('is_active', true).neq('code', 'no_insurance').order('sort_order', { ascending: true }),
    ]);
    // Before migration 109 there is no contract discount; the list still works.
    const { data: found, error } = contractMissing(first.error) ? await list(COLUMNS) : first;
    const data = (found ?? []) as unknown as Record<string, unknown>[];
    if (insurersTableMissing(error)) return NextResponse.json({ available: false, insurers: [], providers: [] });
    if (error) throw new Error(error.message);

    // The contract (migration 109), for the front desk too: an invoice is priced by it.
    const agreed = await loadAgreedPrices(supabase, (data ?? []).map((i: Record<string, unknown>) => i.id as string));

    // What each insurer owes, all time — doctor only.
    const owed = new Map<string, { claims: number; outstanding: number }>();
    if (isDoctor) {
      const claims = await loadClaims(supabase, account.doctor_id);
      for (const c of claims) {
        if (!c.insurer_id || c.outstanding <= 0) continue;
        const o = owed.get(c.insurer_id) ?? { claims: 0, outstanding: 0 };
        o.claims++;
        o.outstanding += c.outstanding;
        owed.set(c.insurer_id, o);
      }
    }

    return NextResponse.json({
      available: true,
      insurers: (data ?? []).map((i: Record<string, unknown>) => ({
        id: i.id as string,
        name: i.name as string,
        provider_code: (i.provider_code as string | null) ?? null,
        coverage_pct: i.coverage_pct == null ? null : num(i.coverage_pct),
        payment_terms_days: (i.payment_terms_days as number | null) ?? null,
        discount_pct: i.discount_pct == null ? null : num(i.discount_pct),
        prices: agreed.get(i.id as string) ?? {},
        active: i.active !== false,
        ...(isDoctor
          ? {
              phone: (i.phone as string | null) ?? null,
              email: (i.email as string | null) ?? null,
              notes: (i.notes as string | null) ?? null,
              open_claims: owed.get(i.id as string)?.claims ?? 0,
              outstanding_egp: round(owed.get(i.id as string)?.outstanding ?? 0),
            }
          : {}),
      })),
      providers: (providers ?? []).map((p: Record<string, unknown>) => ({
        code: p.code as string,
        name: (locale === 'en' ? p.name_en : p.name_ar) as string,
      })),
    });
  } catch (err) {
    console.error('[insurers] list failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: INS_T.failed[locale] }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  let locale: 'ar' | 'en' = 'ar';
  try {
    const body = (await request.json()) as Record<string, unknown>;
    locale = body.locale === 'en' ? 'en' : 'ar';
    const account = await authenticateDoctorWorkspace(request);
    if (!account) return NextResponse.json({ error: INS_T.unauthorized[locale] }, { status: 401 });
    if (!account.doctor_id) return NextResponse.json({ error: INS_T.noProfile[locale] }, { status: 400 });

    const parsed = parseInsurer(body);
    if (!parsed.ok) return NextResponse.json({ error: INS_T[parsed.field][locale] }, { status: 400 });

    const supabase = getDoctorServiceClient();
    if (parsed.value.provider_code) {
      const { data: provider } = await supabase.from('insurance_providers').select('code').eq('code', parsed.value.provider_code).maybeSingle();
      if (!provider) return NextResponse.json({ error: INS_T.provider[locale] }, { status: 400 });
    }

    const { count, error: countError } = await supabase
      .from('doctor_insurers')
      .select('id', { count: 'exact', head: true })
      .eq('doctor_id', account.doctor_id);
    if (insurersTableMissing(countError)) return NextResponse.json({ error: INS_T.notReady[locale] }, { status: 503 });
    if ((count ?? 0) >= MAX_INSURERS) return NextResponse.json({ error: INS_T.limit[locale] }, { status: 400 });

    const insert = (row: Record<string, unknown>) =>
      supabase.from('doctor_insurers').insert({ doctor_id: account.doctor_id, ...row }).select('id').single();
    let { data, error } = await insert(parsed.value);
    if (contractMissing(error)) ({ data, error } = await insert(withoutContract(parsed.value)));
    if (error?.code === '23505') return NextResponse.json({ error: INS_T.duplicate[locale] }, { status: 409 });
    if (error || !data) throw new Error(error?.message ?? 'insurer insert failed');
    await saveAgreedPrices(supabase, account.doctor_id, data.id as string, parsed.prices);
    return NextResponse.json({ success: true, id: data.id }, { status: 201 });
  } catch (err) {
    console.error('[insurers] create failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: INS_T.failed[locale] }, { status: 500 });
  }
}
