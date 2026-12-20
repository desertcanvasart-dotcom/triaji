import { NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@triaji/shared/supabase';
import { getAuthenticatedPatient } from '@/lib/auth/get-patient';
import { patientIdsForPhone } from '@/lib/auth/patient-identity';
import { CANCELLABLE_STATUSES, cancelBlock, type CancelBlock } from '@/lib/booking/patient-bookings';
import { PATIENT_CANCEL_REASONS, cleanCancelNote, isCancelReason } from '@triaji/shared/constants/cancellation';

const BLOCK_MESSAGE: Record<CancelBlock, string> = {
  status: 'الحجز ده مينفعش يتلغي.',
  past: 'ميعاد الحجز فات.',
  paid: 'الحجز مدفوع أونلاين — كلّم العيادة عشان الإلغاء.',
};

/**
 * POST /api/booking/[bookingId]/cancel
 * Lets the signed-in patient cancel their own upcoming booking and frees its
 * slot. Bookings already paid online are left to the clinic.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ bookingId: string }> },
) {
  const { bookingId } = await params;

  const patient = await getAuthenticatedPatient();
  if (!patient) {
    return NextResponse.json({ error: 'غير مصرح' }, { status: 401 });
  }

  // The patient says why, from a fixed list, so the clinic can see and count reasons.
  const body = (await request.json().catch(() => ({}))) as { reason?: unknown; note?: unknown };
  if (!isCancelReason(PATIENT_CANCEL_REASONS, body.reason)) {
    return NextResponse.json({ error: 'اختار سبب الإلغاء.', code: 'reason' }, { status: 400 });
  }
  const reason = body.reason;
  const note = cleanCancelNote(body.note);

  const supabase = createServerClient();

  const { data: booking } = await supabase
    .from('bookings')
    .select('id, patient_id, status, appointment_datetime, slot_id')
    .eq('id', bookingId)
    .maybeSingle();

  // The booking may sit on a sibling row of the same verified phone (guest or clinic-made).
  const ownIds = booking ? await patientIdsForPhone(supabase, patient) : [];
  if (!booking || !ownIds.includes(booking.patient_id as string)) {
    return NextResponse.json({ error: 'الحجز غير موجود' }, { status: 404 });
  }

  const { data: paid } = await supabase
    .from('payment_transactions')
    .select('id')
    .eq('payable_type', 'booking')
    .eq('payable_id', bookingId)
    .eq('status', 'completed')
    .limit(1);

  const block = cancelBlock(
    { status: booking.status as string, appointment_datetime: booking.appointment_datetime as string },
    (paid ?? []).length > 0,
  );
  if (block) {
    return NextResponse.json({ error: BLOCK_MESSAGE[block], code: block }, { status: 409 });
  }

  // Guard on status again so two requests cannot both cancel (and both free the slot).
  const { data: updated, error: updateError } = await supabase
    .from('bookings')
    .update({
      status: 'cancelled',
      cancelled_at: new Date().toISOString(),
      cancelled_by: 'patient',
      cancellation_reason: reason,
      cancellation_note: note,
      updated_at: new Date().toISOString(),
    })
    .eq('id', bookingId)
    .in('status', [...CANCELLABLE_STATUSES])
    .select('id');

  if (updateError) {
    console.error('[booking/cancel] update failed:', updateError);
    return NextResponse.json({ error: 'تعذّر إلغاء الحجز، حاول تاني.' }, { status: 500 });
  }
  if (!updated || updated.length === 0) {
    return NextResponse.json({ error: BLOCK_MESSAGE.status, code: 'status' }, { status: 409 });
  }

  // Give the slot back so someone else can book it.
  if (booking.slot_id) {
    const { error: slotError } = await supabase
      .from('doctor_availability')
      .update({ is_booked: false })
      .eq('id', booking.slot_id as string);
    if (slotError) console.error('[booking/cancel] slot release failed:', slotError);
  }

  return NextResponse.json({ success: true, status: 'cancelled' });
}
