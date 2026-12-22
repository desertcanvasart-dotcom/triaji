import { NextRequest, NextResponse } from 'next/server';
import { authenticateAdmin, requireClinicAccess, tenantScope } from '@/lib/auth/api-auth';
import { createAdminClient } from '@/lib/supabase/server';
import { clinicToday } from '@/lib/clinic/today';

export const dynamic = 'force-dynamic';

/**
 * GET /api/admin/invoices/daily-summary?date=&location= — daily cash totals.
 *
 * `places` lists the clinics of this facility's doctors who work at several;
 * `location` narrows the totals to one of them. Empty when nobody does.
 */
export async function GET(request: NextRequest) {
  const authResult = await authenticateAdmin(request);
  if (authResult instanceof NextResponse) return authResult;
  const { admin } = authResult;
  const clinicCheck = requireClinicAccess(admin);
  if (clinicCheck) return clinicCheck;

  const supabase = createAdminClient();
  const tenant = tenantScope(admin);
  const { searchParams } = request.nextUrl;
  const date = searchParams.get('date') ?? clinicToday();

  // Only a facility's own admin gets the clinic picker (a platform admin sees everyone).
  type Place = { id: string; doctor_id: string; name_ar: string; is_main: boolean; doctor_ar: string | null };
  let places: Place[] = [];
  if (tenant) {
    const { data: rows, error: placesError } = await supabase
      .from('doctor_locations')
      .select('id, doctor_id, name_ar, is_main, doctors!inner(name_ar, tenant_id)')
      .eq('doctors.tenant_id', tenant)
      .order('is_main', { ascending: false })
      .order('sort_order', { ascending: true });
    if (placesError) return NextResponse.json({ error: placesError.message }, { status: 500 });
    const perDoctor = new Map<string, number>();
    for (const r of rows ?? []) perDoctor.set(r.doctor_id, (perDoctor.get(r.doctor_id) ?? 0) + 1);
    places = (rows ?? [])
      .filter((r) => (perDoctor.get(r.doctor_id) ?? 0) > 1)
      .map((r) => {
        const doctor = (Array.isArray(r.doctors) ? r.doctors[0] : r.doctors) as { name_ar: string | null } | null;
        return { id: r.id, doctor_id: r.doctor_id, name_ar: r.name_ar, is_main: !!r.is_main, doctor_ar: doctor?.name_ar ?? null };
      });
  }
  const asked = searchParams.get('location');
  const place = asked ? places.find((p) => p.id === asked) : undefined;
  if (asked && !place) return NextResponse.json({ error: 'العيادة دي مش موجودة' }, { status: 400 });
  // An invoice with no clinic recorded counts as the doctor's main one.
  const atPlace = (locationId: string | null) =>
    !place || locationId === place.id || (place.is_main && locationId === null);

  // Fetch all invoices for the date — only the fields the summary uses
  let query = supabase
    .from('clinic_invoices')
    .select('status, location_id')
    .eq('invoice_date', date);

  if (tenant) query = query.eq('tenant_id', tenant);
  if (place) query = query.eq('doctor_id', place.doctor_id);

  const { data: invoices, error } = await query;

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const allInvoices = (invoices ?? []).filter((i) => atPlace(i.location_id as string | null));

  // Money is counted on the day it was taken, payment by payment: a part
  // payment counts today, and the rest counts on the day it is paid.
  let paymentsQuery = supabase
    .from('clinic_invoice_payments')
    .select('amount_egp, payment_method, clinic_invoices!inner(status, doctor_id, location_id)')
    .eq('payment_date', date)
    .neq('clinic_invoices.status', 'cancelled');
  if (tenant) paymentsQuery = paymentsQuery.eq('tenant_id', tenant);
  if (place) paymentsQuery = paymentsQuery.eq('clinic_invoices.doctor_id', place.doctor_id);
  const { data: allPayments, error: paymentsError } = await paymentsQuery;
  if (paymentsError) {
    return NextResponse.json({ error: paymentsError.message }, { status: 500 });
  }

  const payments = (allPayments ?? []).filter((p) => {
    const inv = (Array.isArray(p.clinic_invoices) ? p.clinic_invoices[0] : p.clinic_invoices) as { location_id: string | null } | null;
    return atPlace(inv?.location_id ?? null);
  });

  // Group by payment method
  const byMethod = new Map<string, { count: number; total: number }>();
  for (const p of payments) {
    const method = p.payment_method ?? 'cash';
    const existing = byMethod.get(method) ?? { count: 0, total: 0 };
    existing.count++;
    existing.total += Number(p.amount_egp);
    byMethod.set(method, existing);
  }

  const byPaymentMethod = Array.from(byMethod.entries()).map(([method, data]) => ({
    method,
    count: data.count,
    total: data.total,
  }));

  return NextResponse.json({
    date,
    places: places.map((p) => ({ id: p.id, name: p.doctor_ar ? `${p.name_ar} · ${p.doctor_ar}` : p.name_ar })),
    totalInvoices: allInvoices.length,
    totalRevenue: payments.reduce((sum, p) => sum + Number(p.amount_egp), 0),
    byPaymentMethod,
    pendingInvoices: allInvoices.filter((i) => i.status !== 'paid' && i.status !== 'cancelled').length,
    paidInvoices: allInvoices.filter((i) => i.status === 'paid').length,
  });
}
