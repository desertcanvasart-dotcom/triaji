import { NextRequest, NextResponse } from 'next/server';
import { normalizePatientPhone } from '@triaji/shared/constants/phone';
import { authenticateAdmin, tenantScope } from '@/lib/auth/api-auth';
import { canTakeBookings } from '@/lib/auth/types';
import { sendManualBookingConfirmation } from '@triaji/shared/lib/booking/manual-confirmation';
import { bookingsAwaitingPayment } from '@triaji/shared/lib/booking/awaiting-payment';
import { createAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/** GET /api/admin/bookings — list with filters + pagination */
export async function GET(request: NextRequest) {
  const authResult = await authenticateAdmin(request);
  if (authResult instanceof NextResponse) return authResult;

  const { admin } = authResult;
  const supabase = createAdminClient();
  const tenant = tenantScope(admin);

  const { searchParams } = request.nextUrl;
  const status = searchParams.get('status') ?? '';
  const doctor = searchParams.get('doctor') ?? '';
  const dateFrom = searchParams.get('dateFrom') ?? '';
  const dateTo = searchParams.get('dateTo') ?? '';
  const sortBy = searchParams.get('sortBy') ?? 'appointment_datetime';
  const page = parseInt(searchParams.get('page') ?? '1', 10);
  const limit = parseInt(searchParams.get('limit') ?? '20', 10);
  const offset = (page - 1) * limit;

  let query = supabase
    .from('bookings')
    .select(`
      *,
      patients(name_ar, phone_number),
      doctors!inner(id, name_ar, name_en, specialty_id, specialties!inner(name_en, name_ar)),
      triage_sessions!fk_session_booking(id, chief_complaint_ar, determined_specialty_id, urgency_level)
    `, { count: 'exact' })
    .order(sortBy === 'created_at' ? 'created_at' : 'appointment_datetime', { ascending: false })
    .range(offset, offset + limit - 1);

  if (tenant) {
    query = query.eq('tenant_id', tenant);
  }
  if (status) {
    query = query.eq('status', status);
  }
  if (doctor) {
    query = query.eq('doctor_id', doctor);
  }
  if (dateFrom) {
    query = query.gte('appointment_datetime', dateFrom);
  }
  if (dateTo) {
    query = query.lte('appointment_datetime', dateTo);
  }

  const { data, count, error } = await query;

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Paid online but cancelled: the patient has no appointment and somebody must act.
  const cancelledIds = (data ?? []).filter((b) => b.status === 'cancelled').map((b) => b.id as string);
  const paidReference = new Map<string, string>();
  if (cancelledIds.length > 0) {
    const { data: paid, error: paidError } = await supabase
      .from('payment_transactions')
      .select('payable_id, triaji_reference')
      .eq('payable_type', 'booking')
      .eq('status', 'completed')
      .in('payable_id', cancelledIds);
    if (paidError) return NextResponse.json({ error: paidError.message }, { status: 500 });
    for (const p of paid ?? []) paidReference.set(p.payable_id as string, p.triaji_reference as string);
  }

  const awaiting = await bookingsAwaitingPayment(supabase, data ?? []);

  // Flatten the joined patient onto each row (the table reads patient_name/phone).
  const bookings = (data ?? []).map((b) => {
    const patient = Array.isArray(b.patients) ? b.patients[0] : b.patients;
    return {
      ...b,
      patient_name: patient?.name_ar ?? null,
      patient_phone: patient?.phone_number ?? '',
      awaiting_payment: awaiting.has(b.id as string),
      paid_but_cancelled: paidReference.get(b.id as string) ?? null,
    };
  });

  return NextResponse.json({ bookings, total: count ?? 0, page, limit });
}

/**
 * POST /api/admin/bookings — create a booking manually (receptionist/admin
 * booking a patient into an open slot, no triage session required).
 *
 * Only front-desk and facility-management roles may do this. The booking is
 * stamped with who took it (booked_by_*) and the patient gets a WhatsApp/SMS
 * confirmation, since they never saw a booking screen themselves.
 */
export async function POST(request: NextRequest) {
  const authResult = await authenticateAdmin(request);
  if (authResult instanceof NextResponse) return authResult;

  const { admin } = authResult;
  if (!canTakeBookings(admin.role)) {
    return NextResponse.json(
      { error: 'Your role cannot create bookings.' },
      { status: 403 }
    );
  }

  const supabase = createAdminClient();
  const tenant = tenantScope(admin);

  const body = await request.json();
  const doctorId: string = body['doctor_id'];
  const slotId: string = body['slot_id'];
  const patientName = (body['patient_name'] ?? '').toString().trim();
  const rawPhone = (body['patient_phone'] ?? '').toString().trim();
  const notes = (body['notes'] ?? '').toString().trim() || null;

  if (!doctorId || !slotId || !patientName || !rawPhone) {
    return NextResponse.json(
      { error: 'doctor_id, slot_id, patient_name and patient_phone are required.' },
      { status: 400 }
    );
  }
  // Same clean-up as the walk-in forms, so one patient is stored one way.
  const patientPhone = normalizePatientPhone(rawPhone);
  if (!patientPhone) {
    return NextResponse.json({ error: 'Enter a valid Egyptian phone number.' }, { status: 400 });
  }

  // Verify the doctor is in the admin's scope.
  let doctorQuery = supabase
    .from('doctors')
    .select('id, tenant_id, name_ar, title_ar, clinic_address_ar')
    .eq('id', doctorId);
  if (tenant) doctorQuery = doctorQuery.eq('tenant_id', tenant);
  const { data: doctor } = await doctorQuery.single();
  if (!doctor) {
    return NextResponse.json({ error: 'Doctor not found in your scope.' }, { status: 404 });
  }
  const bookingTenant = (doctor.tenant_id as string | null) ?? tenant;

  // The slot must belong to this doctor and still be open.
  const { data: slot } = await supabase
    .from('doctor_availability')
    .select('id, slot_datetime, duration_minutes, is_booked')
    .eq('id', slotId)
    .eq('doctor_id', doctorId)
    .single();
  if (!slot) {
    return NextResponse.json({ error: 'Slot not found for this doctor.' }, { status: 404 });
  }
  if (slot.is_booked) {
    return NextResponse.json({ error: 'That slot is full.' }, { status: 409 });
  }

  // Refuse a slot inside the doctor's day off / time off — online booking
  // already does, and a slot can outlive the time off added on top of it.
  const slotStart = new Date(slot.slot_datetime as string).getTime();
  const slotEnd = slotStart + ((slot.duration_minutes as number | null) ?? 30) * 60_000;
  const { data: timeOff } = await supabase
    .from('doctor_time_off')
    .select('id')
    .eq('doctor_id', doctorId)
    .lt('starts_at', new Date(slotEnd).toISOString())
    .gt('ends_at', new Date(slotStart).toISOString())
    .limit(1);
  if (timeOff && timeOff.length > 0) {
    return NextResponse.json(
      { error: 'The doctor is off at that time. Pick another slot.' },
      { status: 409 }
    );
  }

  // Find or create the patient (unique on phone_number + tenant_id).
  let patientQuery = supabase.from('patients').select('id').eq('phone_number', patientPhone);
  patientQuery = bookingTenant ? patientQuery.eq('tenant_id', bookingTenant) : patientQuery.is('tenant_id', null);
  const { data: existingPatient } = await patientQuery.maybeSingle();

  let patientId = existingPatient?.id as string | undefined;
  if (!patientId) {
    const { data: newPatient, error: patientError } = await supabase
      .from('patients')
      .insert({ phone_number: patientPhone, name_ar: patientName, tenant_id: bookingTenant })
      .select('id')
      .single();
    if (patientError || !newPatient) {
      return NextResponse.json({ error: patientError?.message ?? 'Could not create patient.' }, { status: 500 });
    }
    patientId = newPatient.id as string;
  }

  // Take a place in the slot and create the booking under one row lock
  // (migration 093): a slot never takes more patients than the doctor's
  // "patients per slot", and never the same patient twice.
  const { data: rpcResult, error: rpcError } = await supabase.rpc('book_slot_clinic', {
    p_slot_id: slotId,
    p_patient_id: patientId,
    p_doctor_id: doctorId,
    p_tenant_id: bookingTenant,
    p_notes: notes,
    p_booked_by_role: admin.role,
    p_booked_by_user_id: admin.id,
    p_booked_by_name: admin.name,
  });
  if (rpcError) {
    return NextResponse.json({ error: rpcError.message }, { status: 500 });
  }
  const reservation = (Array.isArray(rpcResult) ? rpcResult[0] : rpcResult) as
    | { success: boolean; booking_id: string | null; error_code: string | null }
    | null;
  if (!reservation?.success || !reservation.booking_id) {
    return NextResponse.json(
      {
        error:
          reservation?.error_code === 'SLOT_NOT_FOUND'
            ? 'That slot no longer exists.'
            : 'That slot is full, or this patient is already booked in it.',
      },
      { status: 409 }
    );
  }

  const { data: booking, error: bookingError } = await supabase
    .from('bookings')
    .select()
    .eq('id', reservation.booking_id)
    .single();
  if (bookingError || !booking) {
    return NextResponse.json({ error: bookingError?.message ?? 'Booking not found.' }, { status: 500 });
  }

  // Tell the patient. Best-effort: the booking stands even if nothing sends.
  let clinicName: string | null = null;
  if (bookingTenant) {
    const { data: clinic } = await supabase
      .from('tenants')
      .select('name_ar')
      .eq('id', bookingTenant)
      .maybeSingle();
    clinicName = (clinic?.name_ar as string | null) ?? null;
  }

  // The address of the clinic this slot is at (migration 095), else the doctor's.
  let clinicAddress = doctor.clinic_address_ar as string | null;
  if (booking.location_id) {
    const { data: place } = await supabase
      .from('doctor_locations')
      .select('name_ar, address_ar, area_ar')
      .eq('id', booking.location_id as string)
      .maybeSingle();
    const street = [place?.address_ar, place?.area_ar].filter((x) => x && String(x).trim()).join('، ');
    if (place && street) clinicAddress = `${place.name_ar} — ${street}`;
  }

  const { channel } = await sendManualBookingConfirmation({
    phone: patientPhone,
    patientName,
    doctorTitle: doctor.title_ar as string | null,
    doctorName: doctor.name_ar as string,
    appointmentIso: slot.slot_datetime as string,
    clinicName,
    clinicAddress,
  });

  if (channel) {
    await supabase
      .from('bookings')
      .update({ confirmation_sent_at: new Date().toISOString(), confirmation_channel: channel })
      .eq('id', booking.id);
  }

  return NextResponse.json({ booking, confirmation_channel: channel }, { status: 201 });
}
