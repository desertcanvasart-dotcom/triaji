import { NextRequest, NextResponse } from 'next/server';
import { authenticateAdmin, requireClinicAccess, tenantScope } from '@/lib/auth/api-auth';
import { createAdminClient } from '@/lib/supabase/server';
import { clinicDaysAgo, clinicToday } from '@/lib/clinic/today';

export const dynamic = 'force-dynamic';

/** GET /api/admin/clinic/stats — queue + revenue statistics */
export async function GET(request: NextRequest) {
  const authResult = await authenticateAdmin(request);
  if (authResult instanceof NextResponse) return authResult;
  const { admin } = authResult;
  const clinicCheck = requireClinicAccess(admin);
  if (clinicCheck) return clinicCheck;

  const supabase = createAdminClient();
  const tenant = tenantScope(admin);
  const { searchParams } = request.nextUrl;
  const period = searchParams.get('period') ?? 'today';

  // Determine date range
  const today = clinicToday();
  let dateFrom = today;

  if (period === 'week') {
    dateFrom = clinicDaysAgo(7);
  } else if (period === 'month') {
    dateFrom = clinicDaysAgo(30);
  }

  // Queue stats (queue_date rides along for the daily breakdown below,
  // which previously re-fetched the same rows in a third query)
  let queueQuery = supabase
    .from('clinic_queue')
    .select('status, wait_minutes_actual, queue_date')
    .gte('queue_date', dateFrom)
    .lte('queue_date', today);

  if (tenant) queueQuery = queueQuery.eq('tenant_id', tenant);

  // Revenue stats
  let revenueQuery = supabase
    .from('clinic_invoices')
    .select('patient_pays_egp, status')
    .gte('invoice_date', dateFrom)
    .lte('invoice_date', today);

  if (tenant) revenueQuery = revenueQuery.eq('tenant_id', tenant);

  // Money taken in the period, payment by payment (part payments included).
  let paymentsQuery = supabase
    .from('clinic_invoice_payments')
    .select('amount_egp, clinic_invoices!inner(status)')
    .gte('payment_date', dateFrom)
    .lte('payment_date', today)
    .neq('clinic_invoices.status', 'cancelled');

  if (tenant) paymentsQuery = paymentsQuery.eq('tenant_id', tenant);

  // Independent — run in parallel.
  const [{ data: queueData }, { data: invoiceData }, { data: paymentData }] = await Promise.all([
    queueQuery,
    revenueQuery,
    paymentsQuery,
  ]);
  const entries = queueData ?? [];

  const totalPatients = entries.length;
  const completed = entries.filter((e) => e.status === 'completed').length;
  const noShows = entries.filter((e) => e.status === 'no_show').length;
  const leftBeforeSeen = entries.filter((e) => e.status === 'left').length;

  const waitsWithData = entries
    .filter((e) => e.wait_minutes_actual !== null)
    .map((e) => e.wait_minutes_actual as number);
  const avgWaitMinutes = waitsWithData.length > 0
    ? Math.round(waitsWithData.reduce((a, b) => a + b, 0) / waitsWithData.length)
    : 0;

  const invoices = invoiceData ?? [];

  const totalRevenue = (paymentData ?? []).reduce((sum, p) => sum + Number(p.amount_egp), 0);

  const totalInvoices = invoices.length;

  // Daily breakdown (for charts) — reuses the queue rows fetched above.
  const dailyBreakdown = new Map<string, { total: number; completed: number; noShow: number }>();

  for (const entry of entries) {
    const day = dailyBreakdown.get(entry.queue_date) ?? { total: 0, completed: 0, noShow: 0 };
    day.total++;
    if (entry.status === 'completed') day.completed++;
    if (entry.status === 'no_show') day.noShow++;
    dailyBreakdown.set(entry.queue_date, day);
  }

  return NextResponse.json({
    period,
    queue: {
      totalPatients,
      completed,
      noShows,
      leftBeforeSeen,
      avgWaitMinutes,
    },
    revenue: {
      totalRevenue,
      totalInvoices,
    },
    daily: Array.from(dailyBreakdown.entries()).map(([date, stats]) => ({
      date,
      ...stats,
    })),
  });
}
