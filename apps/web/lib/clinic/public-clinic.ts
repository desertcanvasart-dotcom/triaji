/**
 * Helpers for a clinic's public booking page (/{locale}/clinic/[clinicSlug]).
 */

import type { SupabaseClient } from '@supabase/supabase-js';

/** The clinic's booking mode allows patients to pick a slot online. */
export function allowsSlotBooking(mode: string | null | undefined): boolean {
  return mode === 'slots_only' || mode === 'both';
}

/**
 * Whether `doctorId` practises at the clinic `tenantId` — primary affiliation
 * (doctors.tenant_id) or a doctor_tenants secondary (migration 065), mirroring
 * how the clinic page lists its doctors.
 */
export async function doctorBelongsToClinic(
  supabase: SupabaseClient,
  tenantId: string,
  doctorId: string
): Promise<boolean> {
  const { data: doctor } = await supabase
    .from('doctors')
    .select('tenant_id, is_active')
    .eq('id', doctorId)
    .maybeSingle();
  if (!doctor || doctor.is_active === false) return false;
  if (doctor.tenant_id === tenantId) return true;

  const { data: link } = await supabase
    .from('doctor_tenants')
    .select('doctor_id')
    .eq('doctor_id', doctorId)
    .eq('tenant_id', tenantId)
    .limit(1)
    .maybeSingle();
  return !!link;
}

/** An active clinic and its booking mode, or null. */
export async function loadClinic(
  supabase: SupabaseClient,
  tenantId: string
): Promise<{ id: string; bookingMode: string } | null> {
  const { data: tenant } = await supabase
    .from('tenants')
    .select('id')
    .eq('id', tenantId)
    .eq('tier', 'clinic')
    .eq('is_active', true)
    .maybeSingle();
  if (!tenant) return null;

  const { data: config } = await supabase
    .from('tenant_config')
    .select('clinic_booking_mode')
    .eq('tenant_id', tenantId)
    .maybeSingle();

  return {
    id: tenant.id as string,
    bookingMode: (config?.clinic_booking_mode as string | null) ?? 'walk_in_only',
  };
}

export interface ClinicDoctor {
  id: string;
  name_ar: string;
  name_en: string | null;
  title_ar: string | null;
  photo_url: string | null;
  specialty_ar: string | null;
  specialty_en: string | null;
  /** The visit price at the doctor's clinic here; null when not set or not one price. */
  fee_egp: number | null;
}

/**
 * The doctors on a facility's public page: everyone who belongs to it, except
 * a doctor whose clinic here is turned off.
 */
export async function clinicDoctors(supabase: SupabaseClient, tenantId: string): Promise<ClinicDoctor[]> {
  const { data: affiliations } = await supabase.from('doctor_tenants').select('doctor_id').eq('tenant_id', tenantId);
  const ids = (affiliations ?? []).map((a) => a.doctor_id as string);

  let query = supabase
    .from('doctors')
    .select('id, name_ar, name_en, title_ar, photo_url, specialties(name_ar, name_en)')
    .eq('is_active', true)
    .order('name_ar', { ascending: true });
  query = ids.length > 0 ? query.or(`tenant_id.eq.${tenantId},id.in.(${ids.join(',')})`) : query.eq('tenant_id', tenantId);

  const [doctorsRes, placesRes] = await Promise.all([
    query,
    supabase.from('doctor_locations').select('doctor_id, is_active, visit_fee_egp').eq('tenant_id', tenantId),
  ]);
  if (doctorsRes.error) console.error('[clinic] doctors load failed:', doctorsRes.error.message);
  if (placesRes.error) console.error('[clinic] places load failed:', placesRes.error.message);

  const here = new Map<string, { active: boolean; fees: Set<number | null> }>();
  for (const p of placesRes.data ?? []) {
    const cur = here.get(p.doctor_id as string) ?? { active: false, fees: new Set<number | null>() };
    if (p.is_active) {
      cur.active = true;
      cur.fees.add(p.visit_fee_egp == null ? null : Number(p.visit_fee_egp));
    }
    here.set(p.doctor_id as string, cur);
  }

  return (doctorsRes.data ?? [])
    .filter((d) => here.get(d.id as string)?.active !== false)
    .map((d) => {
      const s = (Array.isArray(d.specialties) ? d.specialties[0] : d.specialties) as
        | { name_ar: string | null; name_en: string | null }
        | null
        | undefined;
      const fees = [...(here.get(d.id as string)?.fees ?? [])];
      return {
        id: d.id as string,
        name_ar: d.name_ar as string,
        name_en: (d.name_en as string | null) ?? null,
        title_ar: (d.title_ar as string | null) ?? null,
        photo_url: (d.photo_url as string | null) ?? null,
        specialty_ar: s?.name_ar ?? null,
        specialty_en: s?.name_en ?? null,
        fee_egp: fees.length === 1 ? fees[0]! : null,
      };
    });
}
