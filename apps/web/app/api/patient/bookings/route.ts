import { NextResponse } from 'next/server';
import { createServerClient } from '@triaji/shared/supabase';
import { getAuthenticatedPatient } from '@/lib/auth/get-patient';
import { patientIdsForPhone } from '@/lib/auth/patient-identity';
import { floatingNow } from '@/lib/slots';
import { CANCELLABLE_STATUSES, cancelBlock } from '@/lib/booking/patient-bookings';

interface BookingRow {
  id: string;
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
      id, appointment_datetime, duration_minutes, status, appointment_type,
      cancelled_by, cancellation_reason,
      doctors ( name_ar, title_ar, clinic_address_ar, specialties:specialty_id ( name_ar, name_en ) ),
      tenants ( name_ar, name_en, phone )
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

  const now = floatingNow();

  const bookings = rows.map((r) => {
    const active = (CANCELLABLE_STATUSES as readonly string[]).includes(r.status);
    const inFuture = new Date(r.appointment_datetime).getTime() > now.getTime();
    return {
      id: r.id,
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
      clinic_address_ar: r.doctors?.clinic_address_ar ?? '',
      clinic_phone: r.tenants?.phone ?? '',
      is_upcoming: active && inFuture,
      paid_online: paidIds.has(r.id),
      cancel_block: cancelBlock(r, paidIds.has(r.id), now),
    };
  });

  return NextResponse.json({ bookings });
}
