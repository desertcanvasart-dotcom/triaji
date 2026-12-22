import { NextRequest, NextResponse } from 'next/server';
import { isUuid } from '@/lib/clinic/claims';
import { clinicToday } from '@/lib/clinic/today';
import { bad, insurerAccess, insurerFailure, isDate, num, patientName } from '@/lib/insurance/insurer';

export const dynamic = 'force-dynamic';

const LIMIT = 500;
const DAY = 86_400_000;

/** GET ?provider_tenant_id=&period_start=&period_end= — approved claims sent in that period and not paid yet. */
export async function GET(request: NextRequest) {
  const a = await insurerAccess(request, 'payments');
  if (a instanceof NextResponse) return a;
  const q = request.nextUrl.searchParams;
  const provider = q.get('provider_tenant_id');
  const start = q.get('period_start');
  const end = q.get('period_end');
  if (!isUuid(provider)) return bad('اختار مقدم الخدمة.');
  if (!isDate(start) || !isDate(end) || start > end) return bad('الفترة غير صحيحة.');
  let query = a.db
    .from('insurance_claims')
    .select('id, claim_number, provider_receives_egp, submitted_at, patients(name_ar)')
    .eq('provider_tenant_id', provider)
    .in('status', ['approved', 'approved_partial'])
    .is('remittance_id', null)
    // A little wider than the period in UTC; the Cairo day is picked below.
    .gte('submitted_at', new Date(Date.parse(start) - DAY).toISOString())
    .lte('submitted_at', new Date(Date.parse(end) + 2 * DAY).toISOString());
  if (a.tenant) query = query.eq('insurer_tenant_id', a.tenant);
  const { data, error } = await query.order('submitted_at', { ascending: true }).limit(LIMIT);
  if (error) return insurerFailure('unpaid claims', error);
  const claims = (data ?? []).filter((c) => {
    const day = clinicToday(new Date(String(c.submitted_at)));
    return day >= start && day <= end;
  });
  return NextResponse.json({
    more: (data ?? []).length === LIMIT,
    claims: claims.map((c) => ({
      id: c.id,
      claim_number: c.claim_number,
      patient_name: patientName(c.patients),
      amount_egp: num(c.provider_receives_egp),
      submitted_at: c.submitted_at,
    })),
  });
}
