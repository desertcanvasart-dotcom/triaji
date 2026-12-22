import { NextRequest, NextResponse } from 'next/server';
import { clinicDaysAgo, clinicToday } from '@/lib/clinic/today';
import { OPEN_CLAIM, OPEN_PREAUTH, insurerAccess, insurerFailure, num, patientName, slaDeadline, slaHours } from '@/lib/insurance/insurer';

export const dynamic = 'force-dynamic';

const DAYS = 7;
const PAGE = 1000;
const MAX = 10_000;

/** The numbers of the insurer's dashboard. */
export async function GET(request: NextRequest) {
  const a = await insurerAccess(request, 'dashboard');
  if (a instanceof NextResponse) return a;
  const { db, tenant } = a;
  const days = Array.from({ length: DAYS }, (_, i) => clinicDaysAgo(DAYS - 1 - i));
  // A little wider than the first day in UTC; the Cairo day is picked below.
  const since = new Date(Date.parse(days[0]!) - 86_400_000).toISOString();

  const claims = async (kind: 'payable' | 'submitted' | 'reviewed') => {
    const rows: { status: string; provider_receives_egp: unknown; submitted_at: string | null; reviewed_at: string | null }[] = [];
    for (let from = 0; from < MAX; from += PAGE) {
      let q = db
        .from('insurance_claims')
        .select('status, provider_receives_egp, submitted_at, reviewed_at')
        .match(scope)
        .neq('status', 'draft');
      if (kind === 'payable') q = q.in('status', ['approved', 'approved_partial']);
      else q = q.gte(kind === 'submitted' ? 'submitted_at' : 'reviewed_at', since);
      const { data, error } = await q.order('id').range(from, from + PAGE - 1);
      if (error) throw error;
      rows.push(...(data ?? []));
      if ((data ?? []).length < PAGE) break;
    }
    return rows;
  };
  // An empty filter for a platform admin, who sees every insurer.
  const scope = tenant ? { insurer_tenant_id: tenant } : {};
  const head = { count: 'exact', head: true } as const;

  try {
    const [cards, preauths, active, urgent, payable, submitted, reviewed, sla] = await Promise.all([
      db.from('patient_insurance_policies').select('id', head).match(scope).eq('status', 'pending_verification').eq('is_active', true),
      db.from('pre_authorization_requests').select('id', head).match(scope).in('status', OPEN_PREAUTH),
      db.from('insurance_claims').select('id', head).match(scope).in('status', OPEN_CLAIM),
      db
        .from('pre_authorization_requests')
        .select('id, procedure_description_ar, urgency, status, submitted_at, patients(name_ar)')
        .match(scope)
        .in('status', OPEN_PREAUTH)
        .in('urgency', ['urgent', 'emergency'])
        .order('submitted_at', { ascending: true })
        .limit(10),
      claims('payable'),
      claims('submitted'),
      claims('reviewed'),
      slaHours(db, tenant),
    ]);
    const error = cards.error ?? preauths.error ?? active.error ?? urgent.error;
    if (error) throw error;

    const week = new Map(days.map((date) => [date, { date, submitted: 0, approved: 0, rejected: 0 }]));
    const day = (at: string | null) => (at ? week.get(clinicToday(new Date(at))) : undefined);
    for (const c of submitted) {
      const d = day(c.submitted_at);
      if (d) d.submitted += 1;
    }
    for (const c of reviewed) {
      const d = day(c.reviewed_at);
      if (!d) continue;
      if (c.status === 'rejected') d.rejected += 1;
      else if (['approved', 'approved_partial', 'paid'].includes(c.status)) d.approved += 1;
    }
    return NextResponse.json({
      pending_verifications: cards.count ?? 0,
      pending_preauths: preauths.count ?? 0,
      active_claims: active.count ?? 0,
      total_payable_egp: Math.round(payable.reduce((sum, c) => sum + num(c.provider_receives_egp), 0) * 100) / 100,
      urgent_preauths: (urgent.data ?? []).map((r) => ({
        id: r.id,
        patient_name: patientName(r.patients),
        procedure: r.procedure_description_ar,
        sla_deadline: slaDeadline(r, sla),
      })),
      weekly_claims: [...week.values()],
    });
  } catch (err) {
    return insurerFailure('stats', err);
  }
}
