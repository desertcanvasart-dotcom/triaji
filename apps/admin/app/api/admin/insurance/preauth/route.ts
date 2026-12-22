import { NextRequest, NextResponse } from 'next/server';
import { insurerAccess, insurerFailure, numOrNull, one, patientName, slaDeadline, slaHours, str } from '@/lib/insurance/insurer';

export const dynamic = 'force-dynamic';

const LIMIT = 200;
const FILTERS: Record<string, string[]> = {
  open: ['submitted', 'under_review'],
  approved: ['approved', 'approved_partial'],
  denied: ['denied'],
};

/** GET ?status= — pre-approval requests; those waiting come oldest first. */
export async function GET(request: NextRequest) {
  const a = await insurerAccess(request, 'review');
  if (a instanceof NextResponse) return a;
  const filter = request.nextUrl.searchParams.get('status') ?? 'all';
  try {
    const sla = await slaHours(a.db, a.tenant);
    let query = a.db
      .from('pre_authorization_requests')
      .select('id, procedure_description_ar, estimated_cost_egp, urgency, status, submitted_at, patients(name_ar), doctors(name_ar)', {
        count: 'exact',
      });
    if (a.tenant) query = query.eq('insurer_tenant_id', a.tenant);
    if (FILTERS[filter]) query = query.in('status', FILTERS[filter]);
    const { data, error, count } = await query.order('submitted_at', { ascending: filter === 'open' }).limit(LIMIT);
    if (error) throw error;
    return NextResponse.json({
      total: count ?? 0,
      requests: (data ?? []).map((r) => ({
        id: r.id,
        patient_name: patientName(r.patients),
        doctor_name: str(one(r.doctors)?.name_ar),
        procedure_description_ar: r.procedure_description_ar,
        estimated_cost_egp: numOrNull(r.estimated_cost_egp),
        urgency: r.urgency,
        status: r.status,
        submitted_at: r.submitted_at,
        sla_deadline: slaDeadline(r, sla),
      })),
    });
  } catch (err) {
    return insurerFailure('preauth list', err);
  }
}
