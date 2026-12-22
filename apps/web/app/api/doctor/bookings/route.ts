import { normalizePatientPhone } from '@triaji/shared/constants/phone';
import { NextRequest, NextResponse } from 'next/server';
import { authenticateDoctorWorkspace, getDoctorServiceClient } from '@/lib/auth/doctor-account';
import { createDirectBooking, SlotNotFoundError, SlotTakenError } from '@/lib/booking/engine';
import { fetchTimeOff, isSlotBlocked, slotIdIsBlocked } from '@/lib/time-off';
import { doctorPlaces } from '@/lib/doctor/locations';

export const dynamic = 'force-dynamic';

/**
 * /api/doctor/bookings — book a patient into one of the doctor's own open
 * slots on a later day (the patient phoned, or is at the desk asking for next
 * week). The Today screen's walk-in only covers "here now".
 *
 * A front-desk route: open to the doctor and to their assistants, like
 * today / calendar. The booking is stamped with who took it (booked_by_*) and
 * the patient gets the same WhatsApp/SMS confirmation as an online booking.
 *
 * GET  → the doctor's open, upcoming slots (time off excluded). With several
 *        clinics each slot carries its clinic's name, so nobody books the wrong one.
 * POST → { slot_id, patient_name, patient_phone, notes?, locale? }
 */

/** How far ahead the slot picker looks. */
const LOOKAHEAD_DAYS = 60;

const T = {
  unauthorized: { ar: 'غير مصرح. يرجى تسجيل الدخول', en: 'Not signed in' },
  noProfile: { ar: 'حسابك لسه مش مربوط بملف طبيب', en: 'Your account is not linked to a doctor profile yet' },
  missing: { ar: 'اختار موعد واكتب اسم المريض ورقم موبايله', en: 'Pick a slot and enter the patient name and mobile number' },
  phone: { ar: 'من فضلك أدخل رقم موبايل مصري صحيح', en: 'Please enter a valid Egyptian mobile number' },
  name: { ar: 'من فضلك أدخل اسم المريض', en: 'Please enter the patient name' },
  slot: { ar: 'الموعد ده مش متاح، اختار موعد تاني', en: 'That slot is not available — please pick another' },
  failed: { ar: 'حدث خطأ غير متوقع', en: 'Something went wrong, please try again' },
} as const;

type Locale = 'ar' | 'en';

/**
 * "Now" as a floating clinic-local timestamp. Slots are stored as a naive-Z
 * Cairo wall clock, so they must be compared against Cairo's wall clock written
 * the same way — not against the real UTC instant, which runs 2–3 hours behind
 * and would keep offering slots that have already passed.
 */
function cairoNowFloatingIso(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}:${get('second')}.000Z`;
}

export async function GET(request: NextRequest) {
  const locale: Locale = request.nextUrl.searchParams.get('locale') === 'en' ? 'en' : 'ar';
  try {
    const account = await authenticateDoctorWorkspace(request);
    if (!account) {
      return NextResponse.json({ error: T.unauthorized[locale] }, { status: 401 });
    }
    if (!account.doctor_id) {
      return NextResponse.json({ error: T.noProfile[locale] }, { status: 400 });
    }

    const supabase = getDoctorServiceClient();
    const fromIso = cairoNowFloatingIso();
    const toIso = new Date(new Date(fromIso).getTime() + LOOKAHEAD_DAYS * 86_400_000).toISOString();

    const [{ data: slots, error }, blocks, places] = await Promise.all([
      supabase
        .from('doctor_availability')
        .select('id, slot_datetime, duration_minutes, location_id')
        .eq('doctor_id', account.doctor_id)
        .eq('is_booked', false)
        .gt('slot_datetime', fromIso)
        .lt('slot_datetime', toIso)
        .order('slot_datetime', { ascending: true })
        .limit(500),
      fetchTimeOff(supabase, account.doctor_id, fromIso, toIso),
      doctorPlaces(supabase, account.doctor_id),
    ]);

    if (error) {
      console.error('[doctor/bookings GET]', error.message);
      return NextResponse.json({ error: T.failed[locale] }, { status: 500 });
    }

    const open = (slots ?? []).filter(
      (s) => !isSlotBlocked(s.slot_datetime as string, s.duration_minutes as number | null, blocks)
    );

    // A slot whose clinic was deleted counts as the main clinic's.
    const main = places.find((p) => p.is_main) ?? null;
    const clinicOf = (locationId: string | null) => {
      if (places.length < 2) return null;
      const p = places.find((x) => x.id === locationId) ?? main;
      return p ? { name_ar: p.name_ar, name_en: p.name_en } : null;
    };

    return NextResponse.json({
      slots: open.map(({ location_id, ...s }) => ({ ...s, clinic: clinicOf(location_id as string | null) })),
    });
  } catch (err) {
    console.error('[doctor/bookings GET]', err);
    return NextResponse.json({ error: T.failed[locale] }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  let locale: Locale = 'ar';
  try {
    const body = (await request.json()) as Record<string, unknown>;
    locale = body.locale === 'en' ? 'en' : 'ar';

    const account = await authenticateDoctorWorkspace(request);
    if (!account) {
      return NextResponse.json({ error: T.unauthorized[locale] }, { status: 401 });
    }
    if (!account.doctor_id) {
      return NextResponse.json({ error: T.noProfile[locale] }, { status: 400 });
    }
    const doctorId = account.doctor_id;

    const slotId = typeof body.slot_id === 'string' ? body.slot_id : '';
    const name = typeof body.patient_name === 'string' ? body.patient_name.trim() : '';
    const rawPhone = typeof body.patient_phone === 'string' ? body.patient_phone.trim() : '';
    const notes = typeof body.notes === 'string' ? body.notes.trim() : '';

    if (!slotId || !name || !rawPhone) {
      return NextResponse.json({ error: T.missing[locale] }, { status: 400 });
    }
    // Same clean-up as the walk-in forms, so one patient is stored one way.
    const phone = normalizePatientPhone(rawPhone);
    if (!phone) {
      return NextResponse.json({ error: T.phone[locale] }, { status: 400 });
    }
    if (name.length < 2 || name.length > 100) {
      return NextResponse.json({ error: T.name[locale] }, { status: 400 });
    }

    const supabase = getDoctorServiceClient();

    // The slot must be one of this doctor's own, open, and still ahead.
    const [{ data: slot }, { data: doctor }] = await Promise.all([
      supabase
        .from('doctor_availability')
        .select('id, slot_datetime, is_booked')
        .eq('id', slotId)
        .eq('doctor_id', doctorId)
        .maybeSingle(),
      supabase.from('doctors').select('tenant_id').eq('id', doctorId).maybeSingle(),
    ]);
    if (
      !slot ||
      slot.is_booked ||
      new Date(slot.slot_datetime as string).getTime() <= new Date(cairoNowFloatingIso()).getTime()
    ) {
      return NextResponse.json({ error: T.slot[locale] }, { status: 409 });
    }
    // Time off added after the slot was created — same answer as a taken slot.
    if (await slotIdIsBlocked(supabase, slotId)) {
      return NextResponse.json({ error: T.slot[locale] }, { status: 409 });
    }

    const result = await createDirectBooking({
      tenantId: (doctor?.tenant_id as string | null) ?? null,
      doctorId,
      slotId,
      patientName: name,
      phoneNumber: phone,
      notes: notes || undefined,
      bookedBy: {
        role: account.actor.role,
        userId: account.actor.user_id,
        name: account.actor.name,
      },
    });

    return NextResponse.json({
      success: true,
      booking_id: result.bookingId,
      appointment_datetime: result.appointmentDatetime,
      confirmation_channel: result.confirmationChannel,
    });
  } catch (err) {
    if (err instanceof SlotTakenError || err instanceof SlotNotFoundError) {
      return NextResponse.json({ error: T.slot[locale] }, { status: 409 });
    }
    console.error('[doctor/bookings POST]', err);
    return NextResponse.json({ error: T.failed[locale] }, { status: 500 });
  }
}
