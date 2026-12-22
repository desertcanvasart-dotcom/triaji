import { NextRequest, NextResponse } from 'next/server';
import { bad, insurerAccess, insurerFailure, slaHours } from '@/lib/insurance/insurer';

export const dynamic = 'force-dynamic';

const MAX_HOURS = 720;
const hours = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= MAX_HOURS ? v : null);

/** How long this insurer takes to answer a pre-approval request. */
export async function GET(request: NextRequest) {
  const a = await insurerAccess(request, 'settings');
  if (a instanceof NextResponse) return a;
  try {
    return NextResponse.json({ settings: await slaHours(a.db, a.tenant) });
  } catch (err) {
    return insurerFailure('settings', err);
  }
}

export async function PUT(request: NextRequest) {
  const a = await insurerAccess(request, 'settings');
  if (a instanceof NextResponse) return a;
  if (!a.tenant) return bad('لا توجد شركة تأمين مرتبطة بحسابك.');
  const body = await request.json().catch(() => null);
  const routine = hours(body?.routine);
  const urgent = hours(body?.urgent);
  if (!routine || !urgent) return bad(`اكتب عدد ساعات صحيح من 1 لـ ${MAX_HOURS}.`);
  if (urgent > routine) return bad('مهلة الطلب العاجل لازم تكون أقل من أو زي مهلة الطلب العادي.');
  const { error } = await a.db
    .from('tenant_config')
    .upsert(
      { tenant_id: a.tenant, pre_auth_sla_hours: routine, urgent_preauth_sla_hours: urgent },
      { onConflict: 'tenant_id' },
    );
  if (error) return insurerFailure('settings save', error);
  return NextResponse.json({ settings: { routine, urgent } });
}
