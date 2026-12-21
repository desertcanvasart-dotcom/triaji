import { NextRequest, NextResponse } from 'next/server';
import { authenticateDoctorWorkspace, getDoctorServiceClient } from '@/lib/auth/doctor-account';
import { floatingNow } from '@/lib/slots';
import { CLINIC_CANCEL_REASONS, cleanCancelNote, isCancelReason } from '@triaji/shared/constants/cancellation';

export const dynamic = 'force-dynamic';

/**
 * PUT /api/doctor/appointments/[id] {status, reason?, note?} — the row actions
 * on "كل المواعيد": confirm, done, missed, cancel. The same rules as the clinic
 * panel (apps/admin …/bookings/[id]/status): pending → confirmed | cancelled;
 * confirmed → completed | no_show | cancelled; cancel only before the time,
 * done / missed only after it. Cancelling gives the slot back.
 */

const VALID_TRANSITIONS: Record<string, string[]> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['completed', 'cancelled', 'no_show'],
};

const T = {
  unauthorized: { ar: 'سجّل دخولك الأول', en: 'Please sign in' },
  noProfile: { ar: 'حسابك لسه مش مربوط بملف طبيب', en: 'Your account is not linked to a doctor profile yet' },
  notFound: { ar: 'الموعد ده مش موجود', en: 'Appointment not found' },
  transition: { ar: 'مينفعش تغيّر حالة الموعد ده كده', en: 'This appointment can’t be changed that way' },
  reason: { ar: 'اختار سبب الإلغاء', en: 'Choose a reason for cancelling' },
  past: { ar: 'الموعد ده عدّى، مينفعش يتلغي', en: 'This appointment has passed and can’t be cancelled' },
  future: { ar: 'الموعد لسه مجاش، مينفعش يتعلّم منتهي أو فائت', en: 'This appointment hasn’t happened yet' },
  failed: { ar: 'حصل خطأ، حاول تاني', en: 'Something went wrong, please try again' },
} as const;

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  let locale: 'ar' | 'en' = 'ar';
  try {
    const body = (await request.json()) as { status?: unknown; reason?: unknown; note?: unknown; locale?: unknown };
    locale = body.locale === 'en' ? 'en' : 'ar';
    const account = await authenticateDoctorWorkspace(request);
    if (!account) return NextResponse.json({ error: T.unauthorized[locale] }, { status: 401 });
    if (!account.doctor_id) return NextResponse.json({ error: T.noProfile[locale] }, { status: 400 });

    const { id } = await params;
    const supabase = getDoctorServiceClient();
    const { data: booking } = await supabase
      .from('bookings')
      .select('id, status, doctor_id, appointment_datetime, slot_id')
      .eq('id', id)
      .maybeSingle();
    if (!booking || booking.doctor_id !== account.doctor_id) {
      return NextResponse.json({ error: T.notFound[locale] }, { status: 404 });
    }

    const next = typeof body.status === 'string' ? body.status : '';
    if (!(VALID_TRANSITIONS[booking.status as string] ?? []).includes(next)) {
      return NextResponse.json({ error: T.transition[locale] }, { status: 400 });
    }

    const when = new Date(booking.appointment_datetime as string);
    const now = floatingNow();
    if (next === 'cancelled') {
      if (!isCancelReason(CLINIC_CANCEL_REASONS, body.reason)) {
        return NextResponse.json({ error: T.reason[locale] }, { status: 400 });
      }
      if (when < now) return NextResponse.json({ error: T.past[locale] }, { status: 400 });
    }
    if ((next === 'completed' || next === 'no_show') && when > now) {
      return NextResponse.json({ error: T.future[locale] }, { status: 400 });
    }

    const by = account.actor.role === 'doctor' ? 'doctor' : 'clinic';
    const stamp = new Date().toISOString();
    // Guard on the old status so two clicks can't both apply (or free the slot twice).
    const { data: updated, error } = await supabase
      .from('bookings')
      .update({
        status: next,
        updated_at: stamp,
        ...(next === 'cancelled'
          ? {
              cancelled_at: stamp,
              cancelled_by: by,
              cancellation_reason: body.reason as string,
              cancellation_note: cleanCancelNote(body.note),
            }
          : {}),
        ...(next === 'no_show' ? { no_show_at: stamp, no_show_by: by } : {}),
      })
      .eq('id', id)
      .eq('status', booking.status as string)
      .select('id');
    if (error) {
      console.error('[doctor/appointments] update failed:', error.message);
      return NextResponse.json({ error: T.failed[locale] }, { status: 500 });
    }
    if (!updated || updated.length === 0) {
      return NextResponse.json({ error: T.transition[locale] }, { status: 409 });
    }

    if (next === 'cancelled' && booking.slot_id) {
      const { error: slotError } = await supabase
        .from('doctor_availability')
        .update({ is_booked: false })
        .eq('id', booking.slot_id as string);
      if (slotError) console.error('[doctor/appointments] slot release failed:', slotError.message);
    }

    return NextResponse.json({ success: true, status: next });
  } catch (err) {
    console.error('[doctor/appointments] failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: T.failed[locale] }, { status: 500 });
  }
}
