import { NextRequest, NextResponse } from 'next/server';
import { authenticateDoctorAccount, getDoctorServiceClient } from '@/lib/auth/doctor-account';
import { doctorPlaces, pickPlace, remarkPlaceSlots } from '@/lib/doctor/locations';

export const dynamic = 'force-dynamic';

/**
 * PATCH /api/doctor/availability/capacity — { patients_per_slot: 1..5, location_id? }
 * How many patients can book the same slot at one of the doctor's places
 * (migrations 093, 095). No location_id = the main place. Doctor only.
 *
 * That place's future slots are re-checked against the new number, so raising
 * it opens them again and lowering it closes slots that already hold enough.
 * Bookings already made are never touched.
 */

const T = {
  unauthorized: { ar: 'غير مصرح. يرجى تسجيل الدخول', en: 'Not signed in' },
  invalid: { ar: 'اختار رقم من ١ لـ ٥', en: 'Choose a number from 1 to 5' },
  place: { ar: 'العيادة دي مش موجودة أو متوقفة', en: 'That clinic does not exist or is turned off' },
  failed: { ar: 'حدث خطأ غير متوقع', en: 'Something went wrong, please try again' },
} as const;

export async function PATCH(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const locale = body['locale'] === 'en' ? 'en' : 'ar';
  try {
    const account = await authenticateDoctorAccount(request, { requireVerified: true });
    if (!account || !account.doctor_id) return NextResponse.json({ error: T.unauthorized[locale] }, { status: 401 });

    const n = body['patients_per_slot'];
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > 5) {
      return NextResponse.json({ error: T.invalid[locale] }, { status: 400 });
    }

    const supabase = getDoctorServiceClient();
    const doctorId = account.doctor_id;
    const place = pickPlace(await doctorPlaces(supabase, doctorId), body['location_id']);
    if (!place) return NextResponse.json({ error: T.place[locale] }, { status: 400 });

    // The main place's number is copied onto doctors by trigger (migration 094).
    const { error } = await supabase
      .from('doctor_locations')
      .update({ patients_per_slot: n, updated_at: new Date().toISOString() })
      .eq('id', place.id)
      .eq('doctor_id', doctorId);
    if (error) throw new Error(error.message);

    const { reopened, closed } = await remarkPlaceSlots(supabase, doctorId, place, n);
    return NextResponse.json({ success: true, location_id: place.id, patients_per_slot: n, reopened, closed });
  } catch (err) {
    console.error('[doctor/availability/capacity] failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: T.failed[locale] }, { status: 500 });
  }
}
