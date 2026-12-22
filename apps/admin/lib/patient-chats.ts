import type { SupabaseClient } from '@supabase/supabase-js';
import type { AdminUser } from '@/lib/auth/types';
import { canCallPatients } from '@/lib/callback-requests';

export interface PatientChat {
  id: string;
  startedAt: string;
  emergency: boolean;
  urgency: string | null;
  specialty: string | null;
  complaint: string | null;
  symptoms: string[];
  outcome: string;
}

export const CHAT_DAYS = 30;
const MAX_CHATS = 200;
const DAY = 86_400_000;

/** The hospital whose chats this person may see; null means every hospital (platform admin). */
const hospitalOf = (admin: AdminUser, filter?: string) =>
  admin.role === 'platform_admin' ? (filter ?? null) : admin.tenant_id;

/**
 * The hospital's chats of the last 30 days, emergencies first. Only chats whose
 * patient agreed that the hospital can see a summary, and only the summary:
 * never the messages, name or number. Null when they could not be read.
 */
export async function listPatientChats(
  supabase: SupabaseClient,
  admin: AdminUser,
  tenantFilter?: string
): Promise<PatientChat[] | null> {
  if (!canCallPatients(admin)) return [];
  const tenantId = hospitalOf(admin, tenantFilter);
  const read = (emergency: boolean) =>
    supabase
      .from('triage_sessions')
      .select(
        'id, session_start, status, emergency_triggered, urgency_level, determined_specialty_id, chief_complaint_ar, extracted_symptoms, booking_id'
      )
      .eq('emergency_triggered', emergency)
      .filter('tenant_id', tenantId ? 'eq' : 'not.is', tenantId ?? null)
      .not('consent_given_at', 'is', null)
      .gte('session_start', new Date(Date.now() - CHAT_DAYS * DAY).toISOString())
      .order('session_start', { ascending: false })
      .limit(MAX_CHATS);
  // Read apart, so a busy month of ordinary chats never pushes an emergency off the list.
  const [emergencies, others, specialties] = await Promise.all([
    read(true),
    read(false),
    supabase.from('specialties').select('id, name_en'),
  ]);
  const error = emergencies.error ?? others.error;
  if (error) {
    console.error('[patient chats] list failed:', error.code, error.message);
    return null;
  }
  const names = new Map((specialties.data ?? []).map((s) => [s.id as string, s.name_en as string]));
  return [...emergencies.data!, ...others.data!].map((c) => ({
    id: c.id as string,
    startedAt: c.session_start as string,
    emergency: c.emergency_triggered === true,
    urgency: (c.urgency_level as string | null) ?? null,
    specialty: names.get(c.determined_specialty_id as string) ?? null,
    complaint: (c.chief_complaint_ar as string | null) ?? null,
    symptoms: ((c.extracted_symptoms as string[] | null) ?? []).map((s) => s.replace(/_/g, ' ')),
    outcome: c.emergency_triggered
      ? 'Told to call 123'
      : c.booking_id
        ? 'Booked'
        : c.status === 'completed'
          ? 'Finished, not booked'
          : 'Not finished',
  }));
}

/** How many chats started since a date; null when they could not be counted. */
export async function countChatsSince(supabase: SupabaseClient, tenantId: string | null, since: Date) {
  let query = supabase
    .from('triage_sessions')
    .select('id', { count: 'exact', head: true })
    .gte('session_start', since.toISOString());
  if (tenantId) query = query.eq('tenant_id', tenantId);
  const { count, error } = await query;
  if (error) console.error('[patient chats] count failed:', error.code, error.message);
  return error ? null : count;
}
