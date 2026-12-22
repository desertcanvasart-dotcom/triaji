import { NextRequest, NextResponse } from 'next/server';
import { isUuid } from '@/lib/clinic/claims';
import { clinicToday } from '@/lib/clinic/today';
import { bad, insurerAccess, insurerFailure, isDate, num, one, str } from '@/lib/insurance/insurer';

export const dynamic = 'force-dynamic';

const LIMIT = 200;
const MAX_CLAIMS = 500;

/** The payments made to providers, newest first. */
export async function GET(request: NextRequest) {
  const a = await insurerAccess(request, 'payments');
  if (a instanceof NextResponse) return a;
  let query = a.db
    .from('remittance_records')
    .select(
      'id, remittance_number, period_start, period_end, total_claims, total_amount_egp, status, paid_at, payment_reference, tenants!remittance_records_provider_tenant_id_fkey(name_ar)',
      { count: 'exact' },
    );
  if (a.tenant) query = query.eq('insurer_tenant_id', a.tenant);
  const { data, error, count } = await query.order('created_at', { ascending: false }).limit(LIMIT);
  if (error) return insurerFailure('payments', error);
  return NextResponse.json({
    total: count ?? 0,
    can_pay: a.admin.role !== 'insurance_admin',
    remittances: (data ?? []).map(({ tenants, ...r }) => ({
      ...r,
      total_amount_egp: num(r.total_amount_egp),
      provider_name: str(one(tenants)?.name_ar) ?? '—',
    })),
  });
}

const ERRORS: Record<string, string> = {
  no_claims: 'اختار مطالبة واحدة على الأقل.',
  claims_changed: 'مطالبة من دول اتسددت أو اتغيّرت. حدّث الصفحة وراجع القايمة.',
  one_insurer: 'المطالبات لازم تكون لنفس شركة التأمين.',
};

/** Record a payment for approved claims of one provider. The amount is always their total. */
export async function POST(request: NextRequest) {
  const a = await insurerAccess(request, 'pay');
  if (a instanceof NextResponse) return a;
  const body = await request.json().catch(() => null);
  const ids: unknown[] = Array.isArray(body?.claim_ids) ? body.claim_ids : [];
  if (!isUuid(body?.provider_tenant_id)) return bad('اختار مقدم الخدمة.');
  if (!isDate(body.period_start) || !isDate(body.period_end) || body.period_start > body.period_end) return bad('الفترة غير صحيحة.');
  if (!isDate(body.paid_on) || body.paid_on > clinicToday()) return bad('تاريخ السداد غير صحيح.');
  if (ids.length === 0) return bad('اختار مطالبة واحدة على الأقل.');
  if (ids.length > MAX_CLAIMS || !ids.every(isUuid)) return bad('المطالبات غير صحيحة.');
  const { data, error } = await a.db.rpc('pay_insurance_claims', {
    p_tenant_id: a.tenant,
    p_provider_id: body.provider_tenant_id,
    p_start: body.period_start,
    p_end: body.period_end,
    p_paid_on: body.paid_on,
    p_reference: str(body.reference, 100),
    p_claim_ids: ids,
  });
  if (error) {
    const known = ERRORS[error.message];
    return known ? bad(known, 409) : insurerFailure('payment', error);
  }
  return NextResponse.json({ remittance_number: data }, { status: 201 });
}
