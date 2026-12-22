import type { SupabaseClient } from '@supabase/supabase-js';
import { createTicketToken } from '@/lib/display-token';
import { onlyAt, placeNameIfSeveral, EVERY_PLACE, type PlaceFilter } from '@/lib/doctor/work-place';
import { AVG_VISIT_MINUTES, cairoToday, shortName, waitingAhead } from '@/lib/doctor/queue';

/**
 * Patient self check-in — shared by the kiosk API (app/api/checkin/[token]) and
 * the live ticket API (app/api/checkin/ticket/[ticket]).
 *
 * Both are public: the signed link is the credential. They return only queue
 * numbers, a shortened first name and the doctor/clinic names — never phones,
 * full names or anything clinical.
 */

/** How early before the appointment a patient may check in. */
export const EARLIEST_MINUTES_BEFORE = 120;

/** Per 10 minutes. A kiosk tablet is one IP for the whole waiting room. */
export const CHECKIN_LIMITS = { perIp: 60, perPhone: 6 };

export interface DoctorHeader {
  doctor: { name_ar: string | null; name_en: string | null; title_ar: string | null };
  clinic: { ar: string | null; en: string | null };
}

export async function loadDoctorHeader(supabase: SupabaseClient, doctorId: string): Promise<DoctorHeader | null> {
  const { data: doctor } = await supabase
    .from('doctors')
    .select('name_ar, name_en, title_ar, tenant_id')
    .eq('id', doctorId)
    .maybeSingle();
  if (!doctor) return null;
  let clinic: DoctorHeader['clinic'] = { ar: null, en: null };
  if (doctor.tenant_id) {
    const { data: tenant } = await supabase.from('tenants').select('name_ar, name_en').eq('id', doctor.tenant_id).maybeSingle();
    clinic = { ar: (tenant?.name_ar as string | null) ?? null, en: (tenant?.name_en as string | null) ?? null };
  }
  return {
    doctor: {
      name_ar: (doctor.name_ar as string | null) ?? null,
      name_en: (doctor.name_en as string | null) ?? null,
      title_ar: (doctor.title_ar as string | null) ?? null,
    },
    clinic,
  };
}

/** The number in the room right now (most recently called), if any. */
export async function nowServing(
  supabase: SupabaseClient,
  doctorId: string,
  day: string,
  at: PlaceFilter = EVERY_PLACE
): Promise<number | null> {
  const { data } = await onlyAt(
    supabase
      .from('clinic_queue')
      .select('queue_number')
      .eq('doctor_id', doctorId)
      .eq('queue_date', day)
      .eq('status', 'called'),
    at
  )
    .order('called_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data?.queue_number as number | undefined) ?? null;
}

export interface TicketEntry {
  id: string;
  doctor_id: string;
  queue_date: string;
  queue_number: number;
  status: 'waiting' | 'called' | 'completed' | 'no_show' | 'left' | 'skipped';
  patient_name_ar: string | null;
  arrived_at: string;
  /** The doctor's clinic (migration 097). */
  location_id: string | null;
}

export type TicketState = 'waiting' | 'called' | 'done' | 'expired';

export interface TicketView extends DoctorHeader {
  ticket: string;
  number: number;
  name: string;
  state: TicketState;
  ahead: number;
  wait_minutes: number;
  now_serving: number | null;
  checked_in_at: string;
  date: string;
}

export async function ticketView(
  supabase: SupabaseClient,
  entry: TicketEntry,
  header: DoctorHeader
): Promise<TicketView> {
  const day = cairoToday();
  const today = entry.queue_date === day;
  const state: TicketState = !today
    ? 'expired'
    : entry.status === 'called'
      ? 'called'
      : entry.status === 'waiting' || entry.status === 'skipped'
        ? 'waiting'
        : 'done';
  // Only the patient's own clinic counts: its queue, its room, its name.
  const at: PlaceFilter = entry.location_id
    ? { several: true, place: { id: entry.location_id, is_main: false } }
    : EVERY_PLACE;
  const [ahead, serving, placeName] = await Promise.all([
    state === 'waiting' ? waitingAhead(supabase, entry.doctor_id, day, entry.queue_number, entry.location_id) : 0,
    today ? nowServing(supabase, entry.doctor_id, day, at) : null,
    placeNameIfSeveral(supabase, entry.doctor_id, entry.location_id),
  ]);
  return {
    ...header,
    clinic: placeName ?? header.clinic,
    ticket: createTicketToken(entry.id),
    number: entry.queue_number,
    name: shortName(entry.patient_name_ar),
    state,
    ahead,
    wait_minutes: ahead * AVG_VISIT_MINUTES,
    now_serving: serving,
    checked_in_at: entry.arrived_at,
    date: entry.queue_date,
  };
}

export const TICKET_COLUMNS = 'id, doctor_id, queue_date, queue_number, status, patient_name_ar, arrived_at, location_id';

/** "2026-12-21T14:30:00Z" (floating clinic-local) → minutes since midnight. */
export function wallMinutes(iso: string): number {
  const m = /T(\d{2}):(\d{2})/.exec(iso);
  return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
}
