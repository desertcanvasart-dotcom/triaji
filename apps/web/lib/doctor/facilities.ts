import type { SupabaseClient } from '@supabase/supabase-js';

/** A hospital or clinic on DoctorTrio that the doctor belongs to. */
export interface Facility {
  id: string;
  name_ar: string;
  name_en: string | null;
}

/**
 * The active facilities a doctor belongs to: the primary one
 * (doctors.tenant_id) and any in doctor_tenants (migration 065). A doctor may
 * link their clinics only to these — belonging is granted by the facility or
 * by us, so nobody can put themselves on a hospital's page.
 */
export async function doctorFacilities(supabase: SupabaseClient, doctorId: string): Promise<Facility[]> {
  const [doctor, joins] = await Promise.all([
    supabase.from('doctors').select('tenant_id').eq('id', doctorId).maybeSingle(),
    supabase.from('doctor_tenants').select('tenant_id').eq('doctor_id', doctorId),
  ]);
  if (doctor.error) throw new Error(doctor.error.message);
  if (joins.error) throw new Error(joins.error.message);
  const ids = new Set<string>();
  if (doctor.data?.tenant_id) ids.add(doctor.data.tenant_id as string);
  for (const j of joins.data ?? []) ids.add(j.tenant_id as string);
  if (ids.size === 0) return [];
  const { data, error } = await supabase
    .from('tenants')
    .select('id, name_ar, name_en')
    .in('id', [...ids])
    .eq('is_active', true)
    .order('name_ar', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as Facility[];
}

/**
 * The facility asked for in a clinic form: undefined = not sent, null = none,
 * false = not one the doctor belongs to. The link a clinic already has is
 * always accepted, so an old one never blocks saving the rest of the form.
 */
export async function askedFacility(
  supabase: SupabaseClient,
  doctorId: string,
  body: Record<string, unknown>,
  current: string | null
): Promise<string | null | undefined | false> {
  if (!('tenant_id' in body)) return undefined;
  const v = body['tenant_id'];
  if (v === null || v === '') return null;
  if (typeof v !== 'string') return false;
  if (v === current) return v;
  return (await doctorFacilities(supabase, doctorId)).some((f) => f.id === v) ? v : false;
}
