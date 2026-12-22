import { NextRequest, NextResponse } from 'next/server';
import { CLAIM_COLUMNS, claimsAccess, claimsFailure, isUuid, toClaims } from '@/lib/clinic/claims';

export const dynamic = 'force-dynamic';

const LIMIT = 40;

/**
 * GET /api/admin/invoices/claims/options — what the claim form needs.
 * ?q=    patient name or invoice number; the latest invoices when empty
 * ?id=   one invoice, to change its claim
 * Returns the invoices and every insurer name on offer: those this clinic's
 * doctors already use, then the platform list.
 */
export async function GET(request: NextRequest) {
  const access = await claimsAccess(request);
  if (access instanceof NextResponse) return access;
  const { supabase, tenantId } = access;
  const params = request.nextUrl.searchParams;
  const id = params.get('id');
  // Characters with a meaning in a PostgREST filter can't be part of a search.
  const q = (params.get('q') ?? '').replace(/[,()%*\\"]/g, ' ').trim().slice(0, 60);

  try {
    let query = supabase
      .from('clinic_invoices')
      .select(CLAIM_COLUMNS)
      .eq('tenant_id', tenantId)
      .in('status', ['issued', 'paid']);
    if (id) {
      if (!isUuid(id)) return NextResponse.json({ error: 'الفاتورة دي مش موجودة.' }, { status: 404 });
      query = query.eq('id', id);
    } else if (q) {
      query = query.or(`patient_name_ar.ilike.%${q}%,invoice_number.ilike.%${q}%`);
    }
    const [{ data: rows, error }, { data: doctors, error: doctorsError }, { data: providers }] = await Promise.all([
      query.order('invoice_date', { ascending: false }).order('created_at', { ascending: false }).limit(LIMIT),
      supabase.from('doctors').select('id').eq('tenant_id', tenantId),
      supabase
        .from('insurance_providers')
        .select('code, name_ar')
        .eq('is_active', true)
        .neq('code', 'no_insurance')
        .order('sort_order', { ascending: true }),
    ]);
    if (error || doctorsError) throw new Error((error ?? doctorsError)!.message);

    const { data: used, error: usedError } = await supabase
      .from('doctor_insurers')
      .select('doctor_id, name, provider_code, coverage_pct')
      .in('doctor_id', (doctors ?? []).map((d) => d.id as string))
      .eq('active', true)
      .order('name', { ascending: true });
    if (usedError) throw new Error(usedError.message);

    const names = new Map<string, { name: string; provider_code: string | null; coverage: Record<string, number> }>();
    for (const i of used ?? []) {
      const key = (i.name as string).toLowerCase();
      const entry = names.get(key) ?? { name: i.name as string, provider_code: (i.provider_code as string | null) ?? null, coverage: {} };
      if (i.coverage_pct != null) entry.coverage[i.doctor_id as string] = Number(i.coverage_pct);
      names.set(key, entry);
    }
    const codes = new Set([...names.values()].map((n) => n.provider_code));
    for (const p of providers ?? []) {
      const name = p.name_ar as string;
      if (!names.has(name.toLowerCase()) && !codes.has(p.code as string)) {
        names.set(name.toLowerCase(), { name, provider_code: p.code as string, coverage: {} });
      }
    }

    return NextResponse.json({
      invoices: await toClaims(supabase, (rows ?? []) as Record<string, unknown>[]),
      insurers: [...names.values()],
    });
  } catch (err) {
    return claimsFailure('options', err);
  }
}
