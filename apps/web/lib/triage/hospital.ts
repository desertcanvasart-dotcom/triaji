import type { createServerClient } from '@triaji/shared/supabase';

type Db = ReturnType<typeof createServerClient>;

const UUID = /^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

/**
 * The hospital a chat link names, by its slug (?tenant=) or id (?t=).
 * Null when there is no such active hospital: the patient still gets the
 * general chat. A database failure throws, so a hospital's patient is never
 * sent to the general chat by accident.
 */
export async function hospitalFromLink(supabase: Db, value: unknown): Promise<string | null> {
  if (typeof value !== 'string' || !value.trim()) return null;
  const key = value.trim();
  const { data, error } = await supabase
    .from('tenants')
    .select('id')
    .eq(UUID.test(key) ? 'id' : 'slug', key)
    .eq('is_active', true)
    .maybeSingle();
  if (error) throw new Error('Could not look up the hospital');
  if (!data) console.warn('[session] chat link names no active hospital');
  return (data?.id as string | undefined) ?? null;
}

/**
 * The hospital's doctors in a specialty: its own, and those linked to it.
 * If the lookup fails the list is empty, never someone else's doctors.
 */
export async function hospitalDoctorIds(supabase: Db, tenantId: string, specialtyId: string): Promise<string[]> {
  const [own, linked] = await Promise.all([
    supabase.from('doctors').select('id').eq('tenant_id', tenantId).eq('specialty_id', specialtyId),
    supabase
      .from('doctor_tenants')
      .select('doctor_id, doctors!inner(specialty_id)')
      .eq('tenant_id', tenantId)
      .eq('doctors.specialty_id', specialtyId),
  ]);
  const error = own.error ?? linked.error;
  if (error) console.error('[doctor-matcher] hospital doctors lookup failed:', error.code, error.message);
  return [
    ...new Set([
      ...(own.data ?? []).map((d) => d.id as string),
      ...(linked.data ?? []).map((d) => d.doctor_id as string),
    ]),
  ];
}
