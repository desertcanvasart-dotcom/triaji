/**
 * Saving a quick assessment (migration 099).
 *
 * The page gets a sealed copy of the full assessment next to the result it
 * shows. Nothing is stored until that copy comes back. Sealed (AES-GCM), so an
 * assistant's browser cannot read the possible causes and nobody can change
 * the result before it is saved.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Patient } from './input';
import type { Urgency } from './safety';

/** Long enough for a working day; the queue is per day anyway. */
const VALID_MS = 12 * 60 * 60 * 1000;

export interface SealedAssessment {
  id: string;
  doctor_id: string;
  at: string;
  patient: Patient;
  result: { urgency_level: Urgency } & Record<string, unknown>;
}

function key(): Buffer | null {
  const secret = process.env['DISPLAY_TOKEN_SECRET'] || process.env['SUPABASE_SERVICE_ROLE_KEY'];
  return secret ? createHash('sha256').update(`quick-assessment:${secret}`).digest() : null;
}

/** Null when the server has no secret: the result still shows, it just cannot be saved. */
export function seal(a: Omit<SealedAssessment, 'id' | 'at'>): string | null {
  const k = key();
  if (!k) return null;
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', k, iv);
  const full: SealedAssessment = { ...a, id: randomUUID(), at: new Date().toISOString() };
  const body = Buffer.concat([cipher.update(JSON.stringify(full), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
}

/** Null for anything changed, too old, or made in another doctor's portal. */
export function unseal(token: unknown, doctorId: string): SealedAssessment | null {
  const k = key();
  if (!k || typeof token !== 'string') return null;
  try {
    const raw = Buffer.from(token, 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', k, raw.subarray(0, 12), { authTagLength: 16 });
    decipher.setAuthTag(raw.subarray(12, 28));
    const a = JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8')) as SealedAssessment;
    return a.doctor_id === doctorId && Date.now() - Date.parse(a.at) < VALID_MS ? a : null;
  } catch {
    return null;
  }
}

/** The queue entry an assessment is already saved on, if any. */
export async function savedOn(supabase: SupabaseClient, id: string): Promise<string | null> {
  const { data } = await supabase.from('quick_assessments').select('queue_id').eq('id', id).maybeSingle();
  return (data?.queue_id as string | undefined) ?? null;
}

/** Safe to call twice for the same patient; an assessment never moves to another. */
export async function saveAssessment(
  supabase: SupabaseClient,
  a: SealedAssessment,
  queueId: string,
  actor: { user_id: string; role: 'doctor' | 'assistant' }
): Promise<'saved' | 'taken' | 'failed'> {
  const { error } = await supabase.from('quick_assessments').insert({
    id: a.id,
    doctor_id: a.doctor_id,
    queue_id: queueId,
    urgency: a.result.urgency_level,
    input: a.patient,
    result: a.result,
    assessed_at: a.at,
    created_by: actor.user_id,
    created_by_role: actor.role,
  });
  if (!error) return 'saved';
  if (error.code === '23505') return (await savedOn(supabase, a.id)) === queueId ? 'saved' : 'taken';
  console.error('[quick-assessment] save failed:', error.message);
  return 'failed';
}

/** The latest saved urgency of each queue entry. */
export async function savedUrgencies(supabase: SupabaseClient, queueIds: string[]): Promise<Map<string, Urgency>> {
  if (queueIds.length === 0) return new Map();
  const { data, error } = await supabase
    .from('quick_assessments')
    .select('queue_id, urgency')
    .in('queue_id', queueIds)
    .order('assessed_at', { ascending: true });
  // The day list must still open without it.
  if (error) console.error('[quick-assessment] urgencies not loaded:', error.message);
  return new Map((data ?? []).map((r) => [r.queue_id as string, r.urgency as Urgency]));
}
