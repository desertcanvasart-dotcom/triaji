import { NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@triaji/shared/supabase';
import { normalizePatientPhone } from '@triaji/shared/constants/phone';
import { verifyCheckinToken } from '@/lib/display-token';
import { EVERY_PLACE, isAt, linkPlace, onlyAt, type NamedPlace } from '@/lib/doctor/work-place';
import { allowBookingAttempt } from '@/lib/booking/throttle';
import { announceRegistered, cairoNowMinutes, cairoToday, enqueue, primaryTenant, shortName } from '@/lib/doctor/queue';
import {
  CHECKIN_LIMITS,
  EARLIEST_MINUTES_BEFORE,
  TICKET_COLUMNS,
  loadDoctorHeader,
  nowServing,
  ticketView,
  wallMinutes,
  type TicketEntry,
} from '@/lib/checkin';

export const dynamic = 'force-dynamic';

/**
 * Patient self check-in for one doctor (the signed kiosk / QR link).
 *
 * GET  — the kiosk header: doctor, clinic, the number in the room now.
 * POST — { phone, booking_id?, locale }: finds the caller's booking with this
 *        doctor today and puts them in the queue, returning their ticket.
 *        Already in the queue → the same ticket again (never a second number).
 *
 * A link made for one of the doctor's clinics checks in that clinic's bookings
 * only; a patient booked at another clinic today is told which one.
 *
 * Public (the token is the credential) and throttled per IP and per phone.
 */

type Locale = 'ar' | 'en';

const T = {
  invalidLink: { ar: 'الرابط ده مش شغال. اسأل الاستقبال.', en: 'This link does not work. Please ask at reception.' },
  phone: { ar: 'اكتب رقم موبايل صحيح', en: 'Enter a valid mobile number' },
  tooMany: { ar: 'محاولات كتير. استنى شوية أو اسأل الاستقبال.', en: 'Too many tries. Wait a little or ask at reception.' },
  notFound: {
    ar: 'مش لاقيين حجز النهارده بالرقم ده مع الدكتور. اتفضل كلّم الاستقبال.',
    en: 'We could not find a booking today with this number. Please speak to reception.',
  },
  noClinic: { ar: 'الحضور الذاتي مش متاح للعيادة دي. اسأل الاستقبال.', en: 'Self check-in is not available here. Please ask at reception.' },
  failed: { ar: 'حصل خطأ. حاول تاني أو اسأل الاستقبال.', en: 'Something went wrong. Try again or ask at reception.' },
} as const;

interface MatchRow {
  id: string;
  tenant_id: string | null;
  patient_id: string;
  status: 'pending' | 'confirmed';
  appointment_datetime: string;
  location_id: string | null;
  patients: { name_ar: string | null } | { name_ar: string | null }[] | null;
}

const first = <V,>(v: V | V[] | null): V | null => (Array.isArray(v) ? (v[0] ?? null) : v);

function nextDay(date: string): string {
  const d = new Date(`${date}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** "14:30" from a floating clinic-local timestamp. */
const hhmm = (iso: string) => /T(\d{2}:\d{2})/.exec(iso)?.[1] ?? '';

export async function GET(_request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const link = verifyCheckinToken((await params).token);
  if (!link) return NextResponse.json({ error: 'invalid_link' }, { status: 404 });
  const { doctorId } = link;

  try {
    const supabase = createServerClient();
    const place = link.placeId ? await linkPlace(supabase, doctorId, link.placeId) : null;
    const header = await loadDoctorHeader(supabase, doctorId);
    if (!header || (link.placeId && !place)) return NextResponse.json({ error: 'invalid_link' }, { status: 404 });

    return NextResponse.json(
      {
        ...header,
        clinic: place ? { ar: place.name_ar, en: place.name_en } : header.clinic,
        now_serving: await nowServing(supabase, doctorId, cairoToday(), place ? { several: true, place } : EVERY_PLACE),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('[checkin] header failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: 'unavailable' }, { status: 500 });
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  let locale: Locale = 'ar';
  try {
    const body = (await request.json().catch(() => ({}))) as { phone?: unknown; booking_id?: unknown; locale?: unknown };
    locale = body.locale === 'en' ? 'en' : 'ar';

    const link = verifyCheckinToken((await params).token);
    if (!link) return NextResponse.json({ error: T.invalidLink[locale] }, { status: 404 });
    const { doctorId } = link;

    const phone = normalizePatientPhone(body.phone);
    if (!phone) return NextResponse.json({ error: T.phone[locale] }, { status: 400 });

    if (!(await allowBookingAttempt(`checkin:${doctorId}`, request, phone, CHECKIN_LIMITS))) {
      return NextResponse.json({ error: T.tooMany[locale] }, { status: 429 });
    }

    const supabase = createServerClient();
    const header = await loadDoctorHeader(supabase, doctorId);
    const place: NamedPlace | null = link.placeId ? await linkPlace(supabase, doctorId, link.placeId) : null;
    if (!header || (link.placeId && !place)) return NextResponse.json({ error: T.invalidLink[locale] }, { status: 404 });
    const at = place ? { several: true, place } : EVERY_PLACE;

    const day = cairoToday();
    const respond = async (entry: TicketEntry, extra: Record<string, unknown>) =>
      NextResponse.json({ success: true, ...extra, ...(await ticketView(supabase, entry, header)) });

    // Everyone stored under this phone: the account, clinic rows and children.
    const { data: people } = await supabase.from('patients').select('id').eq('phone_number', phone);
    const patientIds = (people ?? []).map((p) => p.id as string);

    // Already in the queue today (checked in at the desk, or a walk-in)?
    const { data: queued } = await onlyAt(
      supabase
        .from('clinic_queue')
        .select(`${TICKET_COLUMNS}, booking_id`)
        .eq('doctor_id', doctorId)
        .eq('queue_date', day)
        .eq('patient_phone', phone)
        .in('status', ['waiting', 'called', 'skipped']),
      at
    ).order('queue_number', { ascending: true });

    // Today's in-person bookings for those people with this doctor, not yet seen.
    const { data: allBookings, error: bookingError } = patientIds.length
      ? await supabase
          .from('bookings')
          .select('id, tenant_id, patient_id, status, appointment_datetime, appointment_type, location_id, patients(name_ar)')
          .eq('doctor_id', doctorId)
          .in('patient_id', patientIds)
          .in('status', ['pending', 'confirmed'])
          .gte('appointment_datetime', `${day}T00:00:00.000Z`)
          .lt('appointment_datetime', `${nextDay(day)}T00:00:00.000Z`)
          .order('appointment_datetime', { ascending: true })
      : { data: [], error: null };
    if (bookingError) throw new Error(bookingError.message);
    const bookingRows = (allBookings ?? []).filter((b) => isAt(b.location_id as string | null, at));

    const bookingIds = (bookingRows ?? []).map((b) => b.id as string);
    const { data: queuedForBookings } = bookingIds.length
      ? await supabase.from('clinic_queue').select(`${TICKET_COLUMNS}, booking_id`).eq('queue_date', day).in('booking_id', bookingIds)
      : { data: [] };
    const alreadyQueued = new Set((queuedForBookings ?? []).map((q) => q.booking_id as string));

    const open = ((bookingRows ?? []) as (MatchRow & { appointment_type: string | null })[]).filter(
      (b) => b.appointment_type !== 'telehealth' && !alreadyQueued.has(b.id)
    );

    if (open.length === 0) {
      // Already in the queue. With a booking picked, show exactly that ticket;
      // a phone with several people queued (a mother and child) picks again.
      type Queued = TicketEntry & { booking_id: string | null };
      const byId = new Map<string, Queued>();
      for (const q of [...((queuedForBookings ?? []) as Queued[]), ...((queued ?? []) as Queued[])]) byId.set(q.id, q);
      const candidates = [...byId.values()].sort((a, b) => a.queue_number - b.queue_number);
      if (typeof body.booking_id === 'string') {
        const picked = candidates.find((q) => q.booking_id === body.booking_id);
        if (picked) return respond(picked, { already: true });
        return NextResponse.json({ error: T.notFound[locale] }, { status: 404 });
      }
      const withBooking = candidates.filter((q) => q.booking_id);
      if (withBooking.length > 1) {
        const time = new Map((bookingRows ?? []).map((b) => [b.id as string, hhmm(b.appointment_datetime as string)]));
        return NextResponse.json({
          choose: withBooking.map((q) => ({ booking_id: q.booking_id!, name: shortName(q.patient_name_ar), time: time.get(q.booking_id!) ?? '' })),
        });
      }
      if (candidates[0]) return respond(candidates[0], { already: true });
      // Booked today, but at another of the doctor's clinics: say which one.
      const elsewhere = (allBookings ?? []).find(
        (b) => b.appointment_type !== 'telehealth' && b.location_id && !isAt(b.location_id as string, at)
      );
      const other = elsewhere ? await linkPlace(supabase, doctorId, elsewhere.location_id as string) : null;
      if (other) {
        const name = locale === 'en' ? other.name_en || other.name_ar : other.name_ar;
        return NextResponse.json(
          {
            error:
              locale === 'en'
                ? `Your booking today is at another clinic: ${name}. Please speak to reception.`
                : `حجزك النهارده في عيادة تانية: ${name}. اتفضل كلّم الاستقبال.`,
          },
          { status: 404 }
        );
      }
      return NextResponse.json({ error: T.notFound[locale] }, { status: 404 });
    }

    // A parent and child both booked today: let the patient pick who arrived.
    let booking: MatchRow | undefined;
    if (typeof body.booking_id === 'string') {
      booking = open.find((b) => b.id === body.booking_id);
      if (!booking) return NextResponse.json({ error: T.notFound[locale] }, { status: 404 });
    } else if (open.length === 1) {
      booking = open[0];
    } else {
      return NextResponse.json({
        choose: open.map((b) => ({
          booking_id: b.id,
          name: shortName(first(b.patients)?.name_ar),
          time: hhmm(b.appointment_datetime),
        })),
      });
    }
    booking = booking!;

    // Not from home: check-in opens a while before the appointment.
    const opensAt = wallMinutes(booking.appointment_datetime) - EARLIEST_MINUTES_BEFORE;
    if (cairoNowMinutes() < opensAt) {
      const at = `${String(Math.floor(opensAt / 60)).padStart(2, '0')}:${String(opensAt % 60).padStart(2, '0')}`;
      return NextResponse.json(
        {
          error:
            locale === 'en'
              ? `It's a bit early. Check-in for your ${hhmm(booking.appointment_datetime)} appointment opens at ${at}.`
              : `لسه بدري شوية. تقدر تسجّل حضور معاد ${hhmm(booking.appointment_datetime)} من الساعة ${at}.`,
          too_early: true,
        },
        { status: 409 }
      );
    }

    const tenantId = booking.tenant_id ?? (await primaryTenant(supabase, doctorId));
    if (!tenantId) return NextResponse.json({ error: T.noClinic[locale] }, { status: 400 });

    let entry: TicketEntry & { patient_phone: string | null };
    try {
      entry = await enqueue<TicketEntry & { patient_phone: string | null }>(supabase, {
        tenant_id: tenantId,
        doctor_id: doctorId,
        queue_date: day,
        patient_id: booking.patient_id,
        patient_name_ar: first(booking.patients)?.name_ar || (locale === 'en' ? 'Patient' : 'مريض'),
        patient_phone: phone,
        source: 'self_check_in',
        booking_id: booking.id,
        ...(booking.location_id ? { location_id: booking.location_id } : {}),
      });
    } catch (err) {
      // Two taps at once: the other request already queued this booking.
      const { data: raced } = await supabase
        .from('clinic_queue')
        .select(TICKET_COLUMNS)
        .eq('booking_id', booking.id)
        .eq('queue_date', day)
        .limit(1)
        .maybeSingle();
      if (raced) return respond(raced as TicketEntry, { already: true });
      throw err;
    }

    if (booking.status === 'pending') {
      await supabase.from('bookings').update({ status: 'confirmed' }).eq('id', booking.id);
    }

    const notification = await announceRegistered(supabase, doctorId, day, entry);
    return respond(entry, { already: false, notification });
  } catch (err) {
    console.error('[checkin] failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: T.failed[locale] }, { status: 500 });
  }
}
