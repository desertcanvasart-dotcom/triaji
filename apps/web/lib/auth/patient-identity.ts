import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * One person can have several `patients` rows under the same phone number:
 * a row per clinic they visited, a row left behind by each guest booking, and
 * a row per child they added (children are stored under the guardian's phone).
 * These helpers decide which row is "the account" and which rows belong to it.
 */

interface PatientRow {
  id: string;
  name_ar: string | null;
  tenant_id: string | null;
}

async function rowsForPhone(supabase: SupabaseClient, phone: string): Promise<PatientRow[]> {
  const { data } = await supabase
    .from('patients')
    .select('id, name_ar, tenant_id')
    .eq('phone_number', phone)
    .order('created_at', { ascending: true });
  return (data ?? []) as PatientRow[];
}

async function childIdsAmong(supabase: SupabaseClient, ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const { data } = await supabase
    .from('guardian_relationships')
    .select('child_patient_id')
    .in('child_patient_id', ids);
  return new Set((data ?? []).map((r) => r.child_patient_id as string));
}

/**
 * The row a phone number signs in as: the oldest row that is not a child,
 * preferring one that is not tied to a clinic. Null when the phone is new.
 * (A plain `.single()` on the phone fails as soon as there are two rows.)
 */
export async function resolveLoginPatient(
  supabase: SupabaseClient,
  phone: string,
): Promise<{ id: string; name_ar: string | null } | null> {
  const rows = await rowsForPhone(supabase, phone);
  if (rows.length === 0) return null;
  const children = await childIdsAmong(supabase, rows.map((r) => r.id));
  const adults = rows.filter((r) => !children.has(r.id));
  const pick = adults.find((r) => r.tenant_id === null) ?? adults[0];
  return pick ? { id: pick.id, name_ar: pick.name_ar } : null;
}

/**
 * Every patient row that belongs to the signed-in (OTP-verified) phone,
 * always including the session's own row.
 */
export async function patientIdsForPhone(
  supabase: SupabaseClient,
  patient: { phone: string; patientId: string },
): Promise<string[]> {
  const rows = await rowsForPhone(supabase, patient.phone);
  return [...new Set([patient.patientId, ...rows.map((r) => r.id)])];
}
