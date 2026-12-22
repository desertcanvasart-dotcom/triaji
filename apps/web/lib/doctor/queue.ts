import type { SupabaseClient } from '@supabase/supabase-js';
import {
  queueMessagingConfigured,
  sendQueueRegisteredNotification,
} from '@triaji/shared/lib/clinic/queue-notifications';
import { cairoToday } from '@/lib/doctor/expenses';

/**
 * Shared queue helpers for the doctor's Today screen (app/api/doctor/today) and
 * patient self check-in (app/api/checkin). Both number patients per doctor per
 * Cairo calendar day in `clinic_queue`.
 */

export { cairoToday };

/** migration 089 adds 'self_check_in'. */
export type QueueSource = 'walk_in' | 'online_booking' | 'phone_booking' | 'self_check_in';

export interface QueueEntry {
  id: string;
  tenant_id: string;
  doctor_id: string;
  queue_number: number;
  status: 'waiting' | 'called' | 'completed' | 'no_show' | 'left' | 'skipped';
  source: QueueSource;
  booking_id: string | null;
  patient_name_ar: string;
  patient_phone: string | null;
  arrived_at: string;
  called_at: string | null;
}

/** Rough visit length for the "estimated wait" shown to patients. */
export const AVG_VISIT_MINUTES = 15;

/** Minutes since midnight on the Cairo wall clock — appointment times are floating clinic-local. */
export function cairoNowMinutes(now: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Cairo',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return get('hour') * 60 + get('minute');
}

/** The doctor's primary facility — where walk-ins and check-ins are queued. */
export async function primaryTenant(supabase: SupabaseClient, doctorId: string): Promise<string | null> {
  const { data } = await supabase.from('doctors').select('tenant_id').eq('id', doctorId).maybeSingle();
  return (data?.tenant_id as string | null) ?? null;
}

/** Insert a queue entry with the next number, retrying once on a numbering race. */
export async function enqueue<Row extends { queue_number: number } = QueueEntry>(
  supabase: SupabaseClient,
  row: {
    tenant_id: string;
    doctor_id: string;
    queue_date: string;
    patient_id?: string | null;
    patient_name_ar: string;
    patient_phone?: string | null;
    source: QueueSource;
    booking_id?: string | null;
    chief_complaint_ar?: string | null;
    visit_type_id?: string;
    /** The doctor's clinic (migration 097); filled by a trigger when left out. */
    location_id?: string;
  }
): Promise<Row> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const { data: queueNumber, error: rpcError } = await supabase.rpc('next_queue_number', {
      p_tenant_id: row.tenant_id,
      p_doctor_id: row.doctor_id,
      p_date: row.queue_date,
    });
    if (rpcError) throw new Error(rpcError.message);

    const { data, error } = await supabase
      .from('clinic_queue')
      .insert({ ...row, queue_number: queueNumber as number })
      .select()
      .single();

    if (!error) return data as Row;
    if (error.code !== '23505') throw new Error(error.message);
  }
  throw new Error('Could not assign a queue number');
}

/** How many patients are still waiting ahead of this number today (at the same clinic). */
export async function waitingAhead(
  supabase: SupabaseClient,
  doctorId: string,
  day: string,
  queueNumber: number,
  locationId?: string | null
): Promise<number> {
  let query = supabase
    .from('clinic_queue')
    .select('id', { count: 'exact', head: true })
    .eq('doctor_id', doctorId)
    .eq('queue_date', day)
    .eq('status', 'waiting')
    .lt('queue_number', queueNumber);
  if (locationId) query = query.eq('location_id', locationId);
  const { count } = await query;
  return count ?? 0;
}

/**
 * Tell a patient they are in the queue and what their number is. Best effort,
 * and honest about the outcome: 'not_configured' when WhatsApp has no
 * credentials, so the desk knows to say the number out loud.
 */
export async function announceRegistered(
  supabase: SupabaseClient,
  doctorId: string,
  day: string,
  entry: { queue_number: number; patient_phone: string | null; location_id?: string | null }
): Promise<'sent' | 'failed' | 'not_configured' | 'no_phone'> {
  if (!entry.patient_phone) return 'no_phone';
  if (!queueMessagingConfigured()) return 'not_configured';
  try {
    const ahead = await waitingAhead(supabase, doctorId, day, entry.queue_number, entry.location_id);
    const result = await sendQueueRegisteredNotification(entry.patient_phone, entry.queue_number, ahead * AVG_VISIT_MINUTES);
    return result.success ? 'sent' : 'failed';
  } catch (err) {
    console.error('[queue] registered notification failed:', err instanceof Error ? err.message : err);
    return 'failed';
  }
}

/** "أحمد محمود علي" → "أحمد م." — enough for a patient to recognise their own ticket. */
export function shortName(full: string | null | undefined): string {
  const parts = (full ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  return parts.length > 1 ? `${parts[0]} ${Array.from(parts[1]!)[0]}.` : parts[0]!;
}
