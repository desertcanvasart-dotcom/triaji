import { NextRequest, NextResponse } from 'next/server';
import { authenticateDoctorAccount, getDoctorServiceClient } from '@/lib/auth/doctor-account';
import { expensesTableMissing, generateDueExpenses } from '@/lib/doctor/expenses';
import { insurersTableMissing } from '@/lib/doctor/insurers';
import { isAt, onlyAt, reportPlaces } from '@/lib/doctor/work-place';

export const dynamic = 'force-dynamic';

/**
 * GET /api/doctor/reports?from=YYYY-MM-DD&to=YYYY-MM-DD&location=&locale=
 *
 * The doctor's own numbers for a date range: patients seen, appointments and
 * the no-show rate, what was billed, what was actually collected, and the
 * insurance share. Doctor only — assistants work the desk but don't see income.
 *
 * `location` narrows it to one of the doctor's clinics. Expenses and insurer
 * payments are not recorded per clinic, so they and the net profit are left out
 * (null) then rather than mixing one clinic's income with every clinic's costs.
 *
 * Dates are clinic (Cairo) calendar days, the same days the Today screen and
 * the invoices use. Appointment times are a floating clinic wall clock stored
 * as naive-Z, so a day is simply [dayT00:00Z, nextDayT00:00Z).
 */

const MAX_DAYS = 366;
const PAGE = 1000;
const MAX_ROWS = 20000;

const T = {
  unauthorized: { ar: 'غير مصرح. يرجى تسجيل الدخول', en: 'Not signed in' },
  range: { ar: 'اختار فترة صحيحة (سنة بحد أقصى)', en: 'Pick a valid range (one year at most)' },
  clinic: { ar: 'العيادة دي مش موجودة', en: 'That clinic was not found' },
  failed: { ar: 'تعذر تحميل التقارير', en: 'Could not load the reports' },
} as const;

function cairoToday(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

const isDay = (v: string | null): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
const addDays = (day: string, n: number): string => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const num = (v: unknown): number => {
  const n = typeof v === 'string' ? parseFloat(v) : typeof v === 'number' ? v : 0;
  return Number.isFinite(n) ? n : 0;
};
const round = (n: number): number => Math.round(n * 100) / 100;

type Row = Record<string, unknown>;
type Page = PromiseLike<{ data: unknown; error: { message: string } | null }>;

/** PostgREST caps a response at 1000 rows; a busy year is more than that. */
async function fetchAll(page: (from: number, to: number) => Page): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    const batch = (data as Row[] | null) ?? [];
    rows.push(...batch);
    if (batch.length < PAGE) break;
  }
  return rows;
}

interface DayBucket {
  date: string;
  seen: number;
  billed_egp: number;
  collected_egp: number;
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const locale = params.get('locale') === 'en' ? 'en' : 'ar';
  try {
    const account = await authenticateDoctorAccount(request, { requireVerified: true });
    if (!account) return NextResponse.json({ error: T.unauthorized[locale] }, { status: 401 });

    const today = cairoToday();
    const to = isDay(params.get('to')) ? (params.get('to') as string) : today;
    const from = isDay(params.get('from')) ? (params.get('from') as string) : `${today.slice(0, 8)}01`;
    const days = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000) + 1;
    if (days < 1 || days > MAX_DAYS) {
      return NextResponse.json({ error: T.range[locale] }, { status: 400 });
    }

    const empty = {
      from,
      to,
      has_profile: false,
      places: [] as { id: string; name_ar: string; name_en: string | null }[],
      location_id: null as string | null,
      visits: { seen: 0, no_show: 0, left: 0, walk_ins: 0, avg_wait_minutes: null as number | null },
      appointments: { total: 0, completed: 0, no_show: 0, cancelled: 0, upcoming: 0, no_show_rate: null as number | null },
      income: { invoices: 0, subtotal_egp: 0, discount_egp: 0, insurance_egp: 0, billed_egp: 0, collected_egp: 0, outstanding_egp: 0, insurance_share: null as number | null },
      by_day: [] as DayBucket[],
      by_visit_type: [] as { name: string; invoices: number; billed_egp: number }[],
      by_method: [] as { method: string; collected_egp: number }[],
      // null when expenses are not switched on (migration 086 missing): no profit figure then.
      expenses: null as { total_egp: number; unpaid_egp: number; by_category: { category: string; total_egp: number }[] } | null,
      net_profit_egp: null as number | null,
      // Money from insurers (migration 088); null when that is not switched on.
      insurers: null as { received_egp: number; by_insurer: { name: string; received_egp: number }[] } | null,
    };
    if (!account.doctor_id) return NextResponse.json(empty);

    const doctorId = account.doctor_id;
    const supabase = getDoctorServiceClient();
    const dayAfter = addDays(to, 1);
    const picked = await reportPlaces(supabase, doctorId, params.get('location'));
    if (!picked) return NextResponse.json({ error: T.clinic[locale] }, { status: 400 });
    const { at, places } = picked;

    const [queue, bookings, invoices, allPayments, visitTypes] = await Promise.all([
      fetchAll((a, b) =>
        onlyAt(
          supabase
            .from('clinic_queue')
            .select('queue_date, status, source, wait_minutes_actual, booking_id')
            .eq('doctor_id', doctorId)
            .gte('queue_date', from)
            .lte('queue_date', to),
          at
        )
          .order('queue_date', { ascending: true })
          .order('id', { ascending: true })
          .range(a, b)
      ),
      fetchAll((a, b) =>
        onlyAt(
          supabase
            .from('bookings')
            .select('id, appointment_datetime, status')
            .eq('doctor_id', doctorId)
            .gte('appointment_datetime', `${from}T00:00:00.000Z`)
            .lt('appointment_datetime', `${dayAfter}T00:00:00.000Z`),
          at
        )
          .order('appointment_datetime', { ascending: true })
          .order('id', { ascending: true })
          .range(a, b)
      ),
      fetchAll((a, b) =>
        onlyAt(
          supabase
            .from('clinic_invoices')
            .select('id, invoice_date, status, subtotal_egp, discount_egp, insurance_covered, patient_pays_egp, visit_type_id')
            .eq('doctor_id', doctorId)
            .neq('status', 'cancelled')
            .gte('invoice_date', from)
            .lte('invoice_date', to),
          at
        )
          .order('invoice_date', { ascending: true })
          .order('id', { ascending: true })
          .range(a, b)
      ),
      // Money counts on the day it was paid, which can be after the invoice day.
      fetchAll((a, b) =>
        supabase
          .from('clinic_invoice_payments')
          .select('amount_egp, payment_method, payment_date, clinic_invoices!inner(doctor_id, status, location_id)')
          .eq('clinic_invoices.doctor_id', doctorId)
          .neq('clinic_invoices.status', 'cancelled')
          .gte('payment_date', from)
          .lte('payment_date', to)
          .order('payment_date', { ascending: true })
          .order('id', { ascending: true })
          .range(a, b)
      ),
      supabase.from('doctor_visit_types').select('id, name').eq('doctor_id', doctorId),
    ]);

    const payments = allPayments.filter((p) => {
      const inv = (Array.isArray(p.clinic_invoices) ? p.clinic_invoices[0] : p.clinic_invoices) as Row | null;
      return isAt((inv?.location_id as string | null) ?? null, at);
    });

    const buckets = new Map<string, DayBucket>();
    const bucket = (date: string): DayBucket => {
      let b = buckets.get(date);
      if (!b) {
        b = { date, seen: 0, billed_egp: 0, collected_egp: 0 };
        buckets.set(date, b);
      }
      return b;
    };

    // ── Visits: who actually came through the queue ──
    const visits = { ...empty.visits };
    let waitSum = 0;
    let waitCount = 0;
    for (const q of queue) {
      const status = q.status as string;
      if (status === 'completed') {
        visits.seen += 1;
        bucket(q.queue_date as string).seen += 1;
        if (q.source === 'walk_in') visits.walk_ins += 1;
        const wait = q.wait_minutes_actual;
        if (typeof wait === 'number' && wait >= 0) {
          waitSum += wait;
          waitCount += 1;
        }
      } else if (status === 'no_show') visits.no_show += 1;
      else if (status === 'left' || status === 'skipped') visits.left += 1;
    }
    visits.avg_wait_minutes = waitCount ? Math.round(waitSum / waitCount) : null;

    // ── Appointments: booked ahead, and how many of those never came ──
    const appointments = { ...empty.appointments };
    // A walk-in whose exam was opened has a booking too, but nobody booked it.
    const walkInBookings = new Set(queue.filter((q) => q.source === 'walk_in' && q.booking_id).map((q) => q.booking_id as string));
    for (const b of bookings) {
      if (walkInBookings.has(b.id as string)) continue;
      appointments.total += 1;
      const status = b.status as string;
      if (status === 'completed') appointments.completed += 1;
      else if (status === 'no_show') appointments.no_show += 1;
      else if (status === 'cancelled') appointments.cancelled += 1;
      else appointments.upcoming += 1;
    }
    const decided = appointments.completed + appointments.no_show;
    appointments.no_show_rate = decided ? round(appointments.no_show / decided) : null;

    // ── Income ──
    const income = { ...empty.income };
    const typeNames = new Map(((visitTypes.data as Row[] | null) ?? []).map((v) => [v.id as string, v.name as string]));
    const byType = new Map<string, { name: string; invoices: number; billed_egp: number }>();
    for (const inv of invoices) {
      const billed = num(inv.patient_pays_egp);
      income.invoices += 1;
      income.subtotal_egp += num(inv.subtotal_egp);
      income.discount_egp += num(inv.discount_egp);
      income.insurance_egp += num(inv.insurance_covered);
      income.billed_egp += billed;
      bucket(inv.invoice_date as string).billed_egp += billed;
      const key = (inv.visit_type_id as string | null) ?? '';
      const name = key ? (typeNames.get(key) ?? '') : '';
      const entry = byType.get(name) ?? { name, invoices: 0, billed_egp: 0 };
      entry.invoices += 1;
      entry.billed_egp += billed;
      byType.set(name, entry);
    }
    const byMethod = new Map<string, number>();
    for (const p of payments) {
      const amount = num(p.amount_egp);
      income.collected_egp += amount;
      bucket(p.payment_date as string).collected_egp += amount;
      const method = (p.payment_method as string | null) ?? 'cash';
      byMethod.set(method, (byMethod.get(method) ?? 0) + amount);
    }
    for (const key of ['subtotal_egp', 'discount_egp', 'insurance_egp', 'billed_egp', 'collected_egp'] as const) {
      income[key] = round(income[key]);
    }
    // Insurance is owed by the insurer, not the patient, so it sits outside "billed".
    income.outstanding_egp = round(Math.max(0, income.billed_egp - income.collected_egp));
    const gross = income.billed_egp + income.insurance_egp;
    income.insurance_share = gross > 0 ? round(income.insurance_egp / gross) : null;

    // What was spent in the same period (migration 086). Profit is cash in
    // minus cash out: collected, not billed, so unpaid invoices never inflate it.
    let expenses: { total_egp: number; unpaid_egp: number; by_category: { category: string; total_egp: number }[] } | null = null;
    if (!at.place) {
      // Recurring expenses that fell due are written first, so the period is complete.
      await generateDueExpenses(supabase, doctorId);
      const { data: spent, error: spentError } = await supabase
        .from('doctor_expenses')
        .select('category, amount_egp, paid_egp')
        .eq('doctor_id', doctorId)
        .gte('expense_date', from)
        .lte('expense_date', to)
        .limit(MAX_ROWS);
      if (spentError && !expensesTableMissing(spentError)) throw new Error(spentError.message);
      if (!spentError) {
        const sums = new Map<string, number>();
        let unpaid = 0;
        for (const e of spent ?? []) {
          sums.set(e.category as string, (sums.get(e.category as string) ?? 0) + num(e.amount_egp));
          unpaid += num(e.amount_egp) - num(e.paid_egp);
        }
        expenses = {
          unpaid_egp: round(unpaid),
          total_egp: round([...sums.values()].reduce((a, b) => a + b, 0)),
          by_category: [...sums.entries()].map(([category, total]) => ({ category, total_egp: round(total) })).sort((a, b) => b.total_egp - a.total_egp),
        };
      }
    }

    // What insurers paid in the period (migration 088). It is cash in, like
    // what patients paid, so it counts toward profit.
    let insurers: { received_egp: number; by_insurer: { name: string; received_egp: number }[] } | null = null;
    if (!at.place) {
      const { data: received, error: receivedError } = await supabase
        .from('doctor_insurer_payments')
        .select('amount_egp, doctor_insurers(name)')
        .eq('doctor_id', doctorId)
        .gte('payment_date', from)
        .lte('payment_date', to)
        .limit(MAX_ROWS);
      if (receivedError && !insurersTableMissing(receivedError)) throw new Error(receivedError.message);
      if (!receivedError) {
        const sums = new Map<string, number>();
        for (const p of received ?? []) {
          const ins = (Array.isArray(p.doctor_insurers) ? p.doctor_insurers[0] : p.doctor_insurers) as { name?: string } | null;
          const name = ins?.name ?? '—';
          sums.set(name, (sums.get(name) ?? 0) + num(p.amount_egp));
        }
        insurers = {
          received_egp: round([...sums.values()].reduce((a, b) => a + b, 0)),
          by_insurer: [...sums.entries()].map(([name, v]) => ({ name, received_egp: round(v) })).sort((a, b) => b.received_egp - a.received_egp),
        };
      }
    }
    const cashIn = income.collected_egp + (insurers?.received_egp ?? 0);

    return NextResponse.json({
      from,
      to,
      has_profile: true,
      places: places.length > 1 ? places.map(({ id, name_ar, name_en }) => ({ id, name_ar, name_en })) : [],
      location_id: at.place?.id ?? null,
      expenses,
      insurers,
      net_profit_egp: expenses ? round(cashIn - expenses.total_egp) : null,
      visits,
      appointments,
      income,
      by_day: [...buckets.values()]
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((b) => ({ ...b, billed_egp: round(b.billed_egp), collected_egp: round(b.collected_egp) })),
      by_visit_type: [...byType.values()]
        .map((t) => ({ ...t, billed_egp: round(t.billed_egp) }))
        .sort((a, b) => b.billed_egp - a.billed_egp),
      by_method: [...byMethod.entries()]
        .map(([method, amount]) => ({ method, collected_egp: round(amount) }))
        .sort((a, b) => b.collected_egp - a.collected_egp),
    });
  } catch (err) {
    console.error('[doctor/reports] failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: T.failed[locale] }, { status: 500 });
  }
}
