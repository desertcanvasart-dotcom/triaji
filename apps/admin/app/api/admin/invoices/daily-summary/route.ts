import { NextRequest, NextResponse } from 'next/server';
import { authenticateAdmin, requireClinicAccess, tenantScope } from '@/lib/auth/api-auth';
import { createAdminClient } from '@/lib/supabase/server';
import { clinicToday } from '@/lib/clinic/today';

export const dynamic = 'force-dynamic';

/** GET /api/admin/invoices/daily-summary — daily cash totals */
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

  // Fetch all invoices for the date — only the three fields the summary uses
  let query = supabase
    .from('clinic_invoices')
    .select('status, payment_method, patient_pays_egp')
    .eq('invoice_date', date);

  if (tenant) query = query.eq('tenant_id', tenant);

  const { data: invoices, error } = await query;

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const allInvoices = invoices ?? [];

  // Money is counted on the day it was taken, payment by payment: a part
  // payment counts today, and the rest counts on the day it is paid.
  let paymentsQuery = supabase
    .from('clinic_invoice_payments')
    .select('amount_egp, payment_method, clinic_invoices!inner(status)')
    .eq('payment_date', date)
    .neq('clinic_invoices.status', 'cancelled');
  if (tenant) paymentsQuery = paymentsQuery.eq('tenant_id', tenant);
  const { data: payments, error: paymentsError } = await paymentsQuery;
  if (paymentsError) {
    return NextResponse.json({ error: paymentsError.message }, { status: 500 });
  }

  // Group by payment method
  const byMethod = new Map<string, { count: number; total: number }>();
  for (const p of payments ?? []) {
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
    totalInvoices: allInvoices.length,
    totalRevenue: (payments ?? []).reduce((sum, p) => sum + Number(p.amount_egp), 0),
    byPaymentMethod,
    pendingInvoices: allInvoices.filter((i) => i.status !== 'paid' && i.status !== 'cancelled').length,
    paidInvoices: allInvoices.filter((i) => i.status === 'paid').length,
  });
}
