import { NextRequest, NextResponse } from 'next/server';
import { bookingsAwaitingPayment } from '@triaji/shared/lib/booking/awaiting-payment';
import { authenticateAdmin, requireClinicAccess } from '@/lib/auth/api-auth';
import { createAdminClient } from '@/lib/supabase/server';
import { clinicToday } from '@/lib/clinic/today';
import { atPlace, panelPlaces, placeOf } from '@/lib/clinic/places';
import { openInvoices, paidTotals } from '@/lib/clinic/balances';
import { patientPackages, usable } from '@/lib/clinic/packages';
import { normalizePatientPhone } from '@triaji/shared/constants/phone';
import {
  APPOINTMENT_ROLES,
  COLLECT_ROLES,
  QUEUE_ROLES,
  sortDayRows,
  type DayResponse,
  type DayRow,
  type DayRowInvoice,
  type DayRowStatus,
} from '@/lib/clinic/day';

export const dynamic = 'force-dynamic';

const CAIRO_CLOCK = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Cairo',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/**
 * GET /api/admin/day?doctor_id=…&location=…
 * One doctor's whole day on one list: today's appointments and the walk-in
 * queue merged, each with its money (expected price, and the invoice if one
 * was collected). The reception, appointments and billing pages each show one
 * slice of this; the assistant needs all three at once.
 *
 * For a doctor with several clinics, `location` shows one of them: its rows and
 * its money. Empty or no longer valid = the main one; left out = all clinics.
 */
export async function GET(request: NextRequest) {
  const authResult = await authenticateAdmin(request);
  if (authResult instanceof NextResponse) return authResult;
  const { admin } = authResult;
  const clinicCheck = requireClinicAccess(admin);
  if (clinicCheck) return clinicCheck;

  const tenantId = admin.tenant_id;
  const doctorId = request.nextUrl.searchParams.get('doctor_id');
  if (!tenantId) return NextResponse.json({ error: 'Tenant ID required' }, { status: 400 });
  if (!doctorId) return NextResponse.json({ error: 'doctor_id is required' }, { status: 400 });

  const supabase = createAdminClient();
  const today = clinicToday();

  const [doctorRes, queueRes, bookingsRes, invoicesRes, typesRes] = await Promise.all([
    supabase
      .from('doctors')
      .select('id, consultation_fee_egp')
      .eq('id', doctorId)
      .eq('tenant_id', tenantId)
      .maybeSingle(),
    supabase
      .from('clinic_queue')
      .select('id, booking_id, patient_id, patient_name_ar, patient_phone, queue_number, source, status, arrived_at, visit_type_id, location_id')
      .eq('tenant_id', tenantId)
      .eq('doctor_id', doctorId)
      .eq('queue_date', today),
    // appointment_datetime is a floating clinic wall clock, so today's bounds
    // are the same naive day.
    supabase
      .from('bookings')
      .select('id, patient_id, appointment_datetime, status, cancelled_by, cancellation_reason, location_id, patients:patient_id(name_ar, phone_number)')
      .eq('tenant_id', tenantId)
      .eq('doctor_id', doctorId)
      .gte('appointment_datetime', `${today}T00:00:00`)
      .lte('appointment_datetime', `${today}T23:59:59`),
    supabase
      .from('clinic_invoices')
      .select('id, invoice_number, status, patient_pays_egp, payment_method, queue_entry_id, booking_id, created_at, location_id')
      .eq('tenant_id', tenantId)
      .eq('doctor_id', doctorId)
      .eq('invoice_date', today)
      .neq('status', 'cancelled')
      .order('created_at', { ascending: true }),
    supabase.from('doctor_visit_types').select('id, name, price_egp').eq('doctor_id', doctorId),
  ]);

  if (!doctorRes.data) return NextResponse.json({ error: 'Doctor not found' }, { status: 404 });
  const firstError = queueRes.error ?? bookingsRes.error ?? invoicesRes.error ?? typesRes.error;
  if (firstError) return NextResponse.json({ error: firstError.message }, { status: 500 });

  // The price at this facility: the doctor's clinic linked to it (migration
  // 094), else the doctor's own price.
  const { data: herePlace } = await supabase
    .from('doctor_locations')
    .select('visit_fee_egp')
    .eq('doctor_id', doctorId)
    .eq('tenant_id', tenantId)
    .eq('is_active', true)
    .order('is_main', { ascending: false })
    .limit(1)
    .maybeSingle();
  const fee = herePlace?.visit_fee_egp ?? doctorRes.data.consultation_fee_egp;
  const doctorFee = fee == null ? null : Number(fee);

  // Several clinics: which one is shown, and each one's own price.
  const places = await panelPlaces(supabase, doctorId, tenantId);
  const asked = request.nextUrl.searchParams.get('location');
  const shown = asked === null ? null : placeOf(places, asked);
  const at = (locationId: unknown) => atPlace(places, shown?.id, locationId as string | null);
  const placeId = (locationId: unknown) => placeOf(places, locationId as string | null)?.id ?? null;
  const ownFee = doctorRes.data.consultation_fee_egp == null ? null : Number(doctorRes.data.consultation_fee_egp);
  const feeAt = (locationId: unknown) => {
    const own = placeOf(places, locationId as string | null)?.visit_fee_egp;
    if (own != null) return Number(own);
    return places.length > 1 ? ownFee : doctorFee;
  };
  const types = new Map(
    (typesRes.data ?? []).map((t) => [
      t.id as string,
      { name: t.name as string, price: t.price_egp == null ? null : Number(t.price_egp) },
    ]),
  );

  const todayInvoiceIds = (invoicesRes.data ?? []).map((i) => i.id as string);
  const [paid, open, paymentsToday] = await Promise.all([
    paidTotals(supabase, todayInvoiceIds),
    openInvoices(supabase, tenantId),
    // Cash actually taken today for this doctor, whichever day the visit was.
    supabase
      .from('clinic_invoice_payments')
      .select('amount_egp, clinic_invoices!inner(doctor_id, status, location_id)')
      .eq('tenant_id', tenantId)
      .eq('payment_date', today)
      .eq('clinic_invoices.doctor_id', doctorId)
      .neq('clinic_invoices.status', 'cancelled'),
  ]);
  const invoiceOf = (p: { clinic_invoices: unknown }) =>
    (Array.isArray(p.clinic_invoices) ? p.clinic_invoices[0] : p.clinic_invoices) as { location_id?: string | null } | undefined;
  const collected =
    Math.round((paymentsToday.data ?? []).filter((p) => at(invoiceOf(p)?.location_id)).reduce((sum, p) => sum + Number(p.amount_egp), 0) * 100) / 100;

  // A paid invoice wins over a draft one for the same visit.
  const invoiceByQueue = new Map<string, DayRowInvoice>();
  const invoiceByBooking = new Map<string, DayRowInvoice>();
  let remainingToday = 0;
  for (const inv of invoicesRes.data ?? []) {
    const due = Number(inv.patient_pays_egp ?? 0);
    const paidSoFar = inv.status === 'paid' ? Math.max(due, paid.get(inv.id as string) ?? 0) : (paid.get(inv.id as string) ?? 0);
    const row: DayRowInvoice = {
      id: inv.id as string,
      invoice_number: (inv.invoice_number as string | null) ?? null,
      status: inv.status as string,
      amount_egp: due,
      paid_egp: paidSoFar,
      remaining_egp: Math.max(0, Math.round((due - paidSoFar) * 100) / 100),
      payment_method: (inv.payment_method as string | null) ?? null,
    };
    if (row.status !== 'draft' && at(inv.location_id)) remainingToday += row.remaining_egp;
    const put = (map: Map<string, DayRowInvoice>, key: string | null) => {
      if (!key) return;
      const current = map.get(key);
      if (!current || (current.status !== 'paid' && row.status === 'paid')) map.set(key, row);
    };
    put(invoiceByQueue, inv.queue_entry_id as string | null);
    put(invoiceByBooking, inv.booking_id as string | null);
  }

  type BookingRow = NonNullable<typeof bookingsRes.data>[number];
  const bookings = new Map<string, BookingRow>((bookingsRes.data ?? []).map((b) => [b.id as string, b]));
  const patientOf = (b: BookingRow) =>
    (Array.isArray(b.patients) ? b.patients[0] : b.patients) as
      | { name_ar?: string | null; phone_number?: string | null }
      | null
      | undefined;

  const awaiting = await bookingsAwaitingPayment(supabase, bookingsRes.data ?? []);

  const allRows: DayRow[] = [];
  const bookingsInQueue = new Set<string>();

  for (const q of queueRes.data ?? []) {
    const booking = q.booking_id ? bookings.get(q.booking_id as string) : undefined;
    if (booking) bookingsInQueue.add(booking.id as string);
    const type = q.visit_type_id ? types.get(q.visit_type_id as string) : undefined;
    allRows.push({
      key: `q-${q.id}`,
      queue_entry_id: q.id as string,
      booking_id: (q.booking_id as string | null) ?? null,
      booking_status: booking ? (booking.status as string) : null,
      awaiting_payment: false,
      appointment_datetime: booking ? (booking.appointment_datetime as string) : null,
      queue_number: q.queue_number as number,
      patient_id: (q.patient_id as string | null) ?? (booking?.patient_id as string | undefined) ?? null,
      patient_name: (q.patient_name_ar as string) || 'مريض',
      patient_phone: (q.patient_phone as string | null) ?? patientOf(booking as BookingRow)?.phone_number ?? null,
      time: booking
        ? (booking.appointment_datetime as string).slice(11, 16)
        : CAIRO_CLOCK.format(new Date(q.arrived_at as string)),
      // A walk-in keeps being one after the doctor opens its exam (which makes a booking).
      source: q.source === 'walk_in' ? 'walk_in' : 'booking',
      status: q.status as DayRowStatus,
      visit_type_id: (q.visit_type_id as string | null) ?? null,
      visit_type_name: type?.name ?? null,
      expected_egp: type?.price ?? feeAt(q.location_id),
      invoice:
        invoiceByQueue.get(q.id as string) ??
        (q.booking_id ? invoiceByBooking.get(q.booking_id as string) : undefined) ??
        null,
      balance_before_egp: 0,
      package_session: null,
      packages: [],
      prior_no_shows: 0,
      cancelled_by: null,
      cancellation_reason: null,
      location_id: placeId(q.location_id),
    });
  }

  for (const b of bookingsRes.data ?? []) {
    if (bookingsInQueue.has(b.id as string)) continue;
    const status = b.status as string;
    const p = patientOf(b);
    allRows.push({
      key: `b-${b.id}`,
      queue_entry_id: null,
      booking_id: b.id as string,
      booking_status: status,
      awaiting_payment: awaiting.has(b.id as string),
      appointment_datetime: b.appointment_datetime as string,
      queue_number: null,
      patient_id: (b.patient_id as string | null) ?? null,
      patient_name: p?.name_ar || 'مريض',
      patient_phone: p?.phone_number ?? null,
      time: (b.appointment_datetime as string).slice(11, 16),
      source: 'booking',
      status:
        status === 'cancelled' ? 'cancelled' : status === 'no_show' ? 'no_show' : status === 'completed' ? 'completed' : 'booked',
      visit_type_id: null,
      visit_type_name: null,
      expected_egp: feeAt(b.location_id),
      invoice: invoiceByBooking.get(b.id as string) ?? null,
      balance_before_egp: 0,
      package_session: null,
      packages: [],
      prior_no_shows: 0,
      cancelled_by: (b.cancelled_by as string | null) ?? null,
      cancellation_reason: (b.cancellation_reason as string | null) ?? null,
      location_id: placeId(b.location_id),
    });
  }

  const waitingByPlace: Record<string, number> = {};
  for (const r of allRows) {
    if (r.status === 'waiting' && r.location_id) waitingByPlace[r.location_id] = (waitingByPlace[r.location_id] ?? 0) + 1;
  }
  const rows = allRows.filter((r) => at(r.location_id));

  // What each of today's patients still owes from other visits. Matched by
  // phone, since a walk-in often has no patient record.
  const owedByPhone = new Map<string, Array<{ id: string; remaining: number }>>();
  for (const inv of open) {
    if (!inv.phone) continue;
    const list = owedByPhone.get(inv.phone) ?? [];
    list.push({ id: inv.id, remaining: inv.remaining_egp });
    owedByPhone.set(inv.phone, list);
  }
  for (const r of rows) {
    if (!r.patient_phone) continue;
    const phone = normalizePatientPhone(r.patient_phone) ?? r.patient_phone;
    const owed = (owedByPhone.get(phone) ?? []).filter((o) => o.id !== r.invoice?.id);
    r.balance_before_egp = Math.round(owed.reduce((sum, o) => sum + o.remaining, 0) * 100) / 100;
  }

  // Packages: which of today's visits were drawn from one, and which patients
  // still have sessions to use.
  const phoneOf = (r: DayRow) => (r.patient_phone ? (normalizePatientPhone(r.patient_phone) ?? r.patient_phone) : null);
  const phones = [...new Set(rows.map(phoneOf).filter((p): p is string => Boolean(p)))];
  const owned = await patientPackages(supabase, tenantId, phones);
  if (owned.length > 0) {
    const byId = new Map(owned.map((p) => [p.id, p]));
    const { data: sessions } = await supabase
      .from('clinic_package_sessions')
      .select('id, patient_package_id, queue_entry_id, booking_id, session_number')
      .in('patient_package_id', owned.map((p) => p.id))
      .eq('used_on', today);
    for (const r of rows) {
      const phone = phoneOf(r);
      if (!phone) continue;
      r.packages = owned
        .filter((p) => p.patient_phone === phone && usable(p))
        .map((p) => ({ id: p.id, name: p.name, sessions_left: p.sessions_left, sessions_total: p.sessions_total, expires_on: p.expires_on }));
      const used = (sessions ?? []).find(
        (x) =>
          (r.queue_entry_id && x.queue_entry_id === r.queue_entry_id) ||
          (r.booking_id && !x.queue_entry_id && x.booking_id === r.booking_id) ||
          (r.booking_id && x.booking_id === r.booking_id),
      );
      const pkg = used ? byId.get(used.patient_package_id as string) : undefined;
      if (used && pkg) {
        r.package_session = { id: used.id as string, name: pkg.name, number: used.session_number as number, total: pkg.sessions_total };
      }
    }
  }

  // How often each of today's patients did not show up at this clinic before.
  const patientIds = [...new Set(rows.map((r) => r.patient_id).filter((id): id is string => Boolean(id)))];
  if (patientIds.length > 0) {
    const { data: noShows } = await supabase
      .from('bookings')
      .select('patient_id')
      .eq('tenant_id', tenantId)
      .eq('status', 'no_show')
      .lt('appointment_datetime', `${today}T00:00:00`)
      .in('patient_id', patientIds);
    const counts = new Map<string, number>();
    for (const n of noShows ?? []) {
      const id = n.patient_id as string;
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    for (const r of rows) if (r.patient_id) r.prior_no_shows = counts.get(r.patient_id) ?? 0;
  }

  const count = (...s: DayRowStatus[]) => rows.filter((r) => s.includes(r.status)).length;
  const body: DayResponse = {
    date: today,
    rows: sortDayRows(rows),
    summary: {
      total: rows.length,
      booked: count('booked'),
      waiting: count('waiting'),
      in_progress: count('called'),
      completed: count('completed'),
      cancelled: count('cancelled', 'no_show', 'left', 'skipped'),
      collected_egp: collected,
      remaining_egp: Math.round(remainingToday * 100) / 100,
      unpaid_completed: rows.filter((r) => r.status === 'completed' && r.invoice?.status !== 'paid' && !r.package_session).length,
    },
    can: {
      queue: QUEUE_ROLES.includes(admin.role),
      collect: COLLECT_ROLES.includes(admin.role),
      appointments: APPOINTMENT_ROLES.includes(admin.role),
    },
    places: places.map((p) => ({ id: p.id, name_ar: p.name_ar, is_main: p.is_main })),
    location_id: shown?.id ?? null,
    waiting_by_place: waitingByPlace,
  };
  return NextResponse.json(body);
}
