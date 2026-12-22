import { NextRequest, NextResponse } from 'next/server';
import { authenticateDoctorAccount, getDoctorServiceClient } from '@/lib/auth/doctor-account';

export const dynamic = 'force-dynamic';

/**
 * GET /api/doctor/consultation/[bookingId]/flow
 *
 * What the exam page needs to keep the day moving without going back to the
 * Today screen: where this visit stands in today's queue, who is next, and
 * what has been billed and paid for this visit.
 */

function cairoToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
const num = (v: unknown): number => {
  const n = typeof v === 'string' ? parseFloat(v) : typeof v === 'number' ? v : 0;
  return Number.isFinite(n) ? n : 0;
};
const round = (n: number): number => Math.round(n * 100) / 100;

export async function GET(request: NextRequest, { params }: { params: Promise<{ bookingId: string }> }) {
  const locale = request.nextUrl.searchParams.get('locale') === 'en' ? 'en' : 'ar';
  try {
    const account = await authenticateDoctorAccount(request, { requireVerified: true });
    if (!account || !account.doctor_id) {
      return NextResponse.json({ error: locale === 'en' ? 'Not signed in' : 'غير مصرح. يرجى تسجيل الدخول' }, { status: 401 });
    }
    const doctorId = account.doctor_id;
    const { bookingId } = await params;
    const supabase = getDoctorServiceClient();

    const { data: booking } = await supabase
      .from('bookings')
      .select('id, status, slot_id, location_id, doctor_locations:location_id ( visit_fee_egp, is_main )')
      .eq('id', bookingId)
      .eq('doctor_id', doctorId)
      .maybeSingle();
    if (!booking) {
      return NextResponse.json({ error: locale === 'en' ? 'Booking not found' : 'الحجز غير موجود' }, { status: 404 });
    }

    const day = cairoToday();
    // A walk-in billed before its exam was opened has an invoice on the queue
    // entry only, so look for both.
    const { data: entries } = await supabase
      .from('clinic_queue')
      .select('id')
      .eq('doctor_id', doctorId)
      .eq('booking_id', bookingId);
    const visitFilter = [
      `booking_id.eq.${booking.id as string}`,
      ...(entries ?? []).map((e) => `queue_entry_id.eq.${e.id as string}`),
    ].join(',');
    const [queueRes, invoicesRes, doctorRes, slotRes] = await Promise.all([
      supabase
        .from('clinic_queue')
        .select('id, booking_id, queue_number, status, patient_name_ar, visit_type_id, location_id')
        .eq('doctor_id', doctorId)
        .eq('queue_date', day)
        .order('queue_number', { ascending: true }),
      supabase
        .from('clinic_invoices')
        .select('id, invoice_number, status, line_items, subtotal_egp, discount_egp, insurance_covered, patient_pays_egp, visit_type_id')
        .eq('doctor_id', doctorId)
        .or(visitFilter)
        .neq('status', 'cancelled')
        .order('created_at', { ascending: true }),
      supabase.from('doctors').select('consultation_fee_egp').eq('id', doctorId).maybeSingle(),
      booking.slot_id
        ? supabase.from('doctor_availability').select('visit_type_id').eq('id', booking.slot_id).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    // The booked clinic (migration 095): its price, and only its queue — a
    // doctor with two clinics never calls a patient waiting at the other one.
    const place = (Array.isArray(booking.doctor_locations) ? booking.doctor_locations[0] : booking.doctor_locations) as
      | { visit_fee_egp: number | string | null; is_main: boolean }
      | null;
    const placeId = (booking.location_id as string | null) ?? null;
    const atPlace = (loc: string | null) => !placeId || (loc ? loc === placeId : place?.is_main !== false);
    const queue = (queueRes.data ?? []).filter((q) => atPlace((q.location_id as string | null) ?? null));
    const mine = queue.find((q) => q.booking_id === bookingId) ?? null;
    const waiting = queue.filter((q) => q.status === 'waiting');
    const next = waiting[0] ?? null;

    const invoices = invoicesRes.data ?? [];
    const invoiceIds = invoices.map((i) => i.id as string);
    const paidBy = new Map<string, number>();
    if (invoiceIds.length > 0) {
      const { data: payments } = await supabase
        .from('clinic_invoice_payments')
        .select('invoice_id, amount_egp')
        .in('invoice_id', invoiceIds);
      for (const p of payments ?? []) {
        paidBy.set(p.invoice_id as string, (paidBy.get(p.invoice_id as string) ?? 0) + num(p.amount_egp));
      }
    }

    // The visit's own price: its visit type's, else the doctor's standard fee.
    const visitTypeId =
      (mine?.visit_type_id as string | null | undefined) ??
      ((slotRes.data as { visit_type_id?: string | null } | null)?.visit_type_id ?? null);
    let visitType: { id: string; name: string; price_egp: number | null } | null = null;
    if (visitTypeId) {
      const { data: vt } = await supabase
        .from('doctor_visit_types')
        .select('id, name, price_egp')
        .eq('id', visitTypeId)
        .eq('doctor_id', doctorId)
        .maybeSingle();
      if (vt) visitType = { id: vt.id as string, name: vt.name as string, price_egp: vt.price_egp != null ? num(vt.price_egp) : null };
    }
    const standardFee =
      place?.visit_fee_egp != null
        ? num(place.visit_fee_egp)
        : doctorRes.data?.consultation_fee_egp != null
          ? num(doctorRes.data.consultation_fee_egp)
          : null;

    const billed = invoices.map((i) => {
      const paid = round(paidBy.get(i.id as string) ?? 0);
      const due = num(i.patient_pays_egp);
      return {
        id: i.id as string,
        invoice_number: (i.invoice_number as string | null) ?? '',
        status: i.status as string,
        lines: (Array.isArray(i.line_items) ? (i.line_items as Record<string, unknown>[]) : []).map((l) => ({
          description: typeof l.description === 'string' ? l.description : '—',
          qty: Math.max(1, Math.floor(num(l.qty ?? 1))),
          unit_price_egp: num(l.unit_price_egp),
        })),
        subtotal_egp: num(i.subtotal_egp),
        discount_egp: num(i.discount_egp),
        insurance_egp: num(i.insurance_covered),
        patient_pays_egp: due,
        paid_egp: paid,
        remaining_egp: round(Math.max(0, due - paid)),
      };
    });

    return NextResponse.json({
      booking_status: booking.status,
      visit: mine ? { queue_id: mine.id, queue_number: mine.queue_number, status: mine.status } : null,
      next: next
        ? { queue_id: next.id, booking_id: next.booking_id, queue_number: next.queue_number, name: next.patient_name_ar }
        : null,
      waiting_count: waiting.length,
      visit_type: visitType,
      visit_price_egp: visitType?.price_egp ?? standardFee,
      invoices: billed,
      totals: {
        due_egp: round(billed.reduce((s, i) => s + i.patient_pays_egp, 0)),
        paid_egp: round(billed.reduce((s, i) => s + i.paid_egp, 0)),
        remaining_egp: round(billed.reduce((s, i) => s + i.remaining_egp, 0)),
      },
    });
  } catch (err) {
    console.error('[consultation/flow] failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: locale === 'en' ? 'Something went wrong' : 'حدث خطأ غير متوقع' }, { status: 500 });
  }
}
