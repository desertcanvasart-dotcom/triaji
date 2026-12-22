import type { SupabaseClient } from '@supabase/supabase-js';
import { normalizePatientPhone } from '@triaji/shared/constants/phone';

/**
 * A walk-in's exam. The exam page, the prescription and the other documents
 * all hang off a booking, and a walk-in has none. The first time the doctor
 * opens a walk-in, a booking without a slot is made for it and linked to the
 * queue entry. Nothing is sent to the patient, and the visit still counts as
 * a walk-in: its queue entry keeps source 'walk_in'.
 */

export interface WalkInEntry {
  id: string;
  tenant_id: string;
  status: string;
  booking_id: string | null;
  patient_id?: string | null;
  patient_name_ar: string;
  patient_phone: string | null;
  arrived_at: string;
  location_id?: string | null;
}

export type OpenExamResult = { booking_id: string } | { problem: 'phone' | 'closed' };

/** The Cairo wall clock written as naive-Z, the way appointment times are stored. */
export function cairoFloating(instant: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(instant));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}:00.000Z`;
}

/** The clinic's patient with this phone, created when new (as a desk booking does). */
async function patientFor(supabase: SupabaseClient, entry: WalkInEntry): Promise<string | null> {
  if (entry.patient_id) return entry.patient_id;
  const phone = normalizePatientPhone(entry.patient_phone);
  if (!phone) return null;
  const find = async () => {
    const { data, error } = await supabase
      .from('patients')
      .select('id')
      .eq('phone_number', phone)
      .eq('tenant_id', entry.tenant_id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data?.id as string | undefined) ?? null;
  };
  const existing = await find();
  if (existing) return existing;
  const { data, error } = await supabase
    .from('patients')
    .insert({ phone_number: phone, name_ar: entry.patient_name_ar, tenant_id: entry.tenant_id })
    .select('id')
    .single();
  if (!error) return data.id as string;
  // Someone else registered the same phone in between.
  const raced = error.code === '23505' ? await find() : null;
  if (!raced) throw new Error(error.message);
  return raced;
}

/** Safe to call twice: the second call returns the first one's booking. */
export async function openWalkInExam(
  supabase: SupabaseClient,
  doctorId: string,
  entry: WalkInEntry,
  actor: { user_id: string; name: string }
): Promise<OpenExamResult> {
  if (entry.booking_id) return { booking_id: entry.booking_id };
  if (!['waiting', 'called', 'completed'].includes(entry.status)) return { problem: 'closed' };

  const patientId = await patientFor(supabase, entry);
  if (!patientId) return { problem: 'phone' };

  const { data: booking, error } = await supabase
    .from('bookings')
    .insert({
      tenant_id: entry.tenant_id,
      doctor_id: doctorId,
      patient_id: patientId,
      location_id: entry.location_id ?? null,
      appointment_datetime: cairoFloating(entry.arrived_at),
      appointment_type: 'in_person',
      status: entry.status === 'completed' ? 'completed' : 'confirmed',
      booked_by_role: 'doctor',
      booked_by_user_id: actor.user_id,
      booked_by_name: actor.name,
    })
    .select('id')
    .single();
  if (error || !booking) throw new Error(error?.message ?? 'booking insert failed');
  const bookingId = booking.id as string;

  // Only one booking per visit: the link is made only while there is none.
  const { data: linked, error: linkError } = await supabase
    .from('clinic_queue')
    .update({ booking_id: bookingId, patient_id: patientId })
    .eq('id', entry.id)
    .is('booking_id', null)
    .select('id');
  if (!linkError && linked && linked.length > 0) return { booking_id: bookingId };

  // Two clicks at once, or the link failed: take back the spare booking.
  await supabase.from('bookings').delete().eq('id', bookingId);
  if (linkError) throw new Error(linkError.message);
  const { data: current } = await supabase.from('clinic_queue').select('booking_id').eq('id', entry.id).maybeSingle();
  if (!current?.booking_id) throw new Error('walk-in could not be linked to its exam');
  return { booking_id: current.booking_id as string };
}

export interface WalkInVisit {
  name: string;
  chief_complaint: string | null;
}

/**
 * The name and complaint taken at the desk, when this booking is a walk-in's.
 * Patients are matched by phone, so a child brought in on a parent's number
 * shares the parent's record: the visit's papers must carry the name given.
 */
export async function walkInVisit(supabase: SupabaseClient, bookingId: string): Promise<WalkInVisit | null> {
  const { data } = await supabase
    .from('clinic_queue')
    .select('patient_name_ar, chief_complaint_ar')
    .eq('booking_id', bookingId)
    .eq('source', 'walk_in')
    .limit(1)
    .maybeSingle();
  const name = (data?.patient_name_ar as string | null | undefined)?.trim();
  return name ? { name, chief_complaint: (data?.chief_complaint_ar as string | null) ?? null } : null;
}
