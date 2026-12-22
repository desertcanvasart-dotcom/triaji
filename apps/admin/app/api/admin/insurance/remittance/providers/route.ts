import { NextRequest, NextResponse } from 'next/server';
import { insurerAccess, insurerFailure, num, one, str } from '@/lib/insurance/insurer';

export const dynamic = 'force-dynamic';

const PAGE = 1000;
const MAX = 10_000;

/** The providers with approved claims still to be paid, and how much each is owed. */
export async function GET(request: NextRequest) {
  const a = await insurerAccess(request, 'payments');
  if (a instanceof NextResponse) return a;
  const owed = new Map<string, { tenant_id: string; name: string; claims: number; amount: number }>();
  for (let from = 0; from < MAX; from += PAGE) {
    let query = a.db
      .from('insurance_claims')
      .select('id, provider_tenant_id, provider_receives_egp, tenants!insurance_claims_provider_tenant_id_fkey(name_ar)')
      .in('status', ['approved', 'approved_partial'])
      .is('remittance_id', null);
    if (a.tenant) query = query.eq('insurer_tenant_id', a.tenant);
    const { data, error } = await query.order('id').range(from, from + PAGE - 1);
    if (error) return insurerFailure('providers', error);
    for (const c of data ?? []) {
      const id = String(c.provider_tenant_id);
      const p = owed.get(id) ?? { tenant_id: id, name: str(one(c.tenants)?.name_ar) ?? '—', claims: 0, amount: 0 };
      p.claims += 1;
      p.amount = Math.round((p.amount + num(c.provider_receives_egp)) * 100) / 100;
      owed.set(id, p);
    }
    if ((data ?? []).length < PAGE) break;
  }
  return NextResponse.json({ providers: [...owed.values()].sort((x, y) => y.amount - x.amount) });
}
