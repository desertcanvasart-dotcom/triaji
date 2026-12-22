import { NextRequest, NextResponse } from 'next/server';
import { PLACE_EMBED, mapUrl, onePlace, placeAddressAr } from '@/lib/booking/place';
import { createServerClient } from '@triaji/shared/supabase';
import { getAuthenticatedPatient } from '@/lib/auth/get-patient';
import { patientIdsForPhone } from '@/lib/auth/patient-identity';
import { floatingNow } from '@/lib/slots';
import { CANCELLABLE_STATUSES, cancelBlock } from '@/lib/booking/patient-bookings';
import { createDirectBooking, SlotNotFoundError, SlotTakenError } from '@/lib/booking/engine';
import { bookingsAwaitingPayment } from '@triaji/shared/lib/booking/awaiting-payment';
import { redis } from '@/lib/cache/redis';

interface BookingRow {
  id: string;
  doctor_id: string | null;
  appointment_datetime: string;
  duration_minutes: number | null;
  status: string;
  appointment_type: string | null;
  cancelled_by: string | null;
  cancellation_reason: string | null;
  doctors: {
    name_ar: string | null;
    title_ar: string | null;
    clinic_address_ar: string | null;
    specialties: { name_ar: string | null; name_en: string | null } | null;
  } | null;
  tenants: { name_ar: string | null; name_en: string | null; phone: string | null } | null;
  doctor_locations: unknown;
}

/**
 * GET /api/patient/bookings
 * The signed-in patient's appointments, newest first, each flagged as
 * upcoming or not and with whether they can cancel it themselves.
 */
export async function GET() {
  const patient = await getAuthenticatedPatient();
  if (!patient) {
    return NextResponse.json({ error: 'غير مصرح' }, { status: 401 });
  }

  const supabase = createServerClient();

  // Guest bookings and clinic-made bookings sit on sibling rows of the same phone.
  const patientIds = await patientIdsForPhone(supabase, patient);

  const { data, error } = await supabase
    .from('bookings')
    .select(`
      id, doctor_id, appointment_datetime, duration_minutes, status, appointment_type,
      cancelled_by, cancellation_reason,
      doctors ( name_ar, title_ar, clinic_address_ar, specialties:specialty_id ( name_ar, name_en ) ),
      tenants ( name_ar, name_en, phone ),
      ${PLACE_EMBED}
    `)
    .in('patient_id', patientIds)
    .order('appointment_datetime', { ascending: false })
    .limit(60);

  if (error) {
    console.error('[patient/bookings] list failed:', error);
    return NextResponse.json({ error: 'تعذّر تحميل المواعيد' }, { status: 500 });
  }

  const rows = (data ?? []) as unknown as BookingRow[];

  // Which of these were already paid online — those are cancelled by the clinic.
  const paidIds = new Set<string>();
  if (rows.length > 0) {
    const { data: paid } = await supabase
      .from('payment_transactions')
      .select('payable_id')
      .eq('payable_type', 'booking')
      .eq('status', 'completed')
      .in('payable_id', rows.map((r) => r.id));
    for (const p of paid ?? []) paidIds.add(p.payable_id as string);
  }

  const awaiting = await bookingsAwaitingPayment(supabase, rows);

  const now = floatingNow();

  const bookings = rows.map((r) => {
    // The clinic this booking is at (migration 095).
    const place = onePlace(r.doctor_locations);
    const active = (CANCELLABLE_STATUSES as readonly string[]).includes(r.status);
    const inFuture = new Date(r.appointment_datetime).getTime() > now.getTime();
    return {
      id: r.id,
      doctor_id: r.doctor_id ?? null,
      appointment_datetime: r.appointment_datetime,
      duration_minutes: r.duration_minutes ?? 30,
      status: r.status,
      appointment_type: r.appointment_type ?? 'in_person',
      cancelled_by: r.cancelled_by,
      cancellation_reason: r.cancellation_reason,
      doctor_name_ar: r.doctors?.name_ar ?? '',
      doctor_title_ar: r.doctors?.title_ar ?? '',
      specialty_ar: r.doctors?.specialties?.name_ar ?? '',
      specialty_en: r.doctors?.specialties?.name_en ?? r.doctors?.specialties?.name_ar ?? '',
      clinic_name_ar: r.tenants?.name_ar ?? '',
      clinic_name_en: r.tenants?.name_en ?? r.tenants?.name_ar ?? '',
      clinic_address_ar: placeAddressAr(place, r.doctors?.clinic_address_ar) ?? '',
      clinic_phone: place?.phone || r.tenants?.phone || '',
      map_url: mapUrl(place?.lat, place?.lng),
      is_upcoming: active && inFuture,
      paid_online: paidIds.has(r.id),
      awaiting_payment: awaiting.has(r.id),
      cancel_block: cancelBlock(r, paidIds.has(r.id), now),
    };
  });

  return NextResponse.json({ bookings });
}

// ─── POST: book a doctor directly, without triage ───────────────────────────

const BOOK_WINDOW_SECONDS = 10 * 60;
const MAX_BOOKINGS_PER_WINDOW = 4;

const BOOK_T = {
  unauthorized: { ar: 'سجّل دخولك الأول', en: 'Please sign in first' },
  missing: { ar: 'اختار الطبيب والموعد', en: 'Pick a doctor and a time' },
  name: { ar: 'اكتب اسمك بالكامل', en: 'Please enter your full name' },
  doctor: { ar: 'الطبيب ده مش متاح للحجز دلوقتي', en: 'This doctor is not taking bookings right now' },
  slot: { ar: 'الموعد ده مش متاح، اختار موعد تاني', en: 'That time is no longer available — please pick another' },
  tooMany: { ar: 'محاولات كتير، استنى شوية وحاول تاني', en: 'Too many attempts — please wait a few minutes' },
  failed: { ar: 'حصل خطأ، حاول تاني', en: 'Something went wrong, please try again' },
} as const;

/**
 * POST /api/patient/bookings — { doctor_id, slot_id, patient_name?, locale? }
 *
 * A signed-in patient books one of a doctor's open appointments without going
 * through triage. The phone is the one they verified at sign-in, never taken
 * from the request; the name is the one on their account unless it has none.
 */
export async function POST(request: NextRequest) {
  let locale: 'ar' | 'en' = 'ar';
  try {
    const body = (await request.json()) as Record<string, unknown>;
    locale = body.locale === 'en' ? 'en' : 'ar';

    const patient = await getAuthenticatedPatient();
    if (!patient) {
      return NextResponse.json({ error: BOOK_T.unauthorized[locale] }, { status: 401 });
    }

    const doctorId = typeof body.doctor_id === 'string' ? body.doctor_id : '';
    const slotId = typeof body.slot_id === 'string' ? body.slot_id : '';
    if (!doctorId || !slotId) {
      return NextResponse.json({ error: BOOK_T.missing[locale] }, { status: 400 });
    }

    const rateKey = `patient-book:${patient.patientId}`;
    const attempts = Number((await redis.get<string | number>(rateKey)) ?? 0);
    if (attempts >= MAX_BOOKINGS_PER_WINDOW) {
      return NextResponse.json({ error: BOOK_T.tooMany[locale] }, { status: 429 });
    }
    await redis.set(rateKey, String(attempts + 1), { ex: BOOK_WINDOW_SECONDS });

    const supabase = createServerClient();

    const [{ data: account }, { data: doctor }, { data: slot }] = await Promise.all([
      supabase.from('patients').select('name_ar').eq('id', patient.patientId).maybeSingle(),
      supabase
        .from('doctors')
        .select('id, is_active, available_for_booking')
        .eq('id', doctorId)
        .maybeSingle(),
      supabase
        .from('doctor_availability')
        .select('id, slot_datetime, is_booked')
        .eq('id', slotId)
        .eq('doctor_id', doctorId)
        .maybeSingle(),
    ]);

    if (!doctor || doctor.is_active === false || doctor.available_for_booking === false) {
      return NextResponse.json({ error: BOOK_T.doctor[locale] }, { status: 404 });
    }
    if (!slot || slot.is_booked || new Date(slot.slot_datetime as string).getTime() <= floatingNow().getTime()) {
      return NextResponse.json({ error: BOOK_T.slot[locale] }, { status: 409 });
    }

    const savedName = typeof account?.name_ar === 'string' ? account.name_ar.trim() : '';
    const givenName = typeof body.patient_name === 'string' ? body.patient_name.trim().slice(0, 100) : '';
    const name = savedName || givenName;
    if (name.length < 2) {
      return NextResponse.json({ error: BOOK_T.name[locale], needs_name: true }, { status: 400 });
    }
    if (!savedName) {
      await supabase.from('patients').update({ name_ar: name }).eq('id', patient.patientId);
    }

    const result = await createDirectBooking({
      doctorId,
      slotId,
      patientName: name,
      phoneNumber: patient.phone,
    });

    return NextResponse.json({ success: true, booking: result });
  } catch (err) {
    if (err instanceof SlotTakenError || err instanceof SlotNotFoundError) {
      return NextResponse.json({ error: BOOK_T.slot[locale] }, { status: 409 });
    }
    console.error('[patient/bookings] booking failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: BOOK_T.failed[locale] }, { status: 500 });
  }
}
