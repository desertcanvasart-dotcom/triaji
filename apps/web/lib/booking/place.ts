/**
 * The clinic a booking is at (batch 4, stage C).
 *
 * Every slot and booking belongs to one of the doctor's places
 * (doctor_locations, migrations 094/095). What a patient is told and charged
 * comes from THAT place; the old doctor-wide fields are only a fallback for a
 * booking whose place was deleted.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

/** PostgREST embed of a booking's (or slot's) place. */
export const PLACE_EMBED =
  'doctor_locations:location_id ( id, name_ar, name_en, address_ar, area_ar, lat, lng, phone, visit_fee_egp )';

export interface BookedPlace {
  id: string;
  name_ar: string;
  name_en: string | null;
  address_ar: string | null;
  area_ar: string | null;
  lat: number | null;
  lng: number | null;
  phone: string | null;
  visit_fee_egp: number | string | null;
}

/** A place as patients see it when choosing where to book. */
export interface PublicPlace {
  id: string;
  name_ar: string;
  name_en: string | null;
  address_ar: string | null;
  address_en: string | null;
  area_ar: string | null;
  governorate_ar: string | null;
  governorate_en: string | null;
  lat: number | null;
  lng: number | null;
  fee_egp: number | null;
  is_main: boolean;
}

/** Embedded rows come back as an object or a one-item array. */
export function onePlace(value: unknown): BookedPlace | null {
  const v = Array.isArray(value) ? value[0] : value;
  return v && typeof v === 'object' ? (v as BookedPlace) : null;
}

export function mapUrl(lat: number | null | undefined, lng: number | null | undefined): string | null {
  return lat != null && lng != null ? `https://www.google.com/maps?q=${lat},${lng}` : null;
}

/** "Clinic name — street, area", or the doctor-wide address when there is no place. */
export function placeAddressAr(place: BookedPlace | null, fallback: string | null | undefined): string | null {
  if (!place) return fallback?.trim() || null;
  const street = [place.address_ar, place.area_ar].filter((x) => x && x.trim()).join('، ');
  const parts = [place.name_ar, street].filter((x) => x && x.trim());
  return parts.length ? parts.join(' — ') : fallback?.trim() || null;
}

/** The visit price at the place, else the doctor-wide price. */
export function placeFee(place: BookedPlace | null, fallback: number | string | null | undefined): number | null {
  const v = place?.visit_fee_egp ?? fallback;
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * The active places of several doctors, main first, for patient screens.
 * Doctors without a place row are simply missing from the map.
 */
export async function publicPlacesFor(
  supabase: SupabaseClient,
  doctorIds: string[]
): Promise<Map<string, PublicPlace[]>> {
  const out = new Map<string, PublicPlace[]>();
  if (doctorIds.length === 0) return out;
  const { data, error } = await supabase
    .from('doctor_locations')
    .select(
      'id, doctor_id, name_ar, name_en, address_ar, address_en, area_ar, lat, lng, visit_fee_egp, is_main, sort_order, governorates:governorate_id ( name_ar, name_en )'
    )
    .in('doctor_id', doctorIds)
    .eq('is_active', true)
    .order('is_main', { ascending: false })
    .order('sort_order', { ascending: true });
  if (error) {
    console.error('[booking/place] places load failed:', error.message);
    return out;
  }
  for (const r of (data ?? []) as Array<Record<string, unknown>>) {
    const gov = (Array.isArray(r['governorates']) ? r['governorates'][0] : r['governorates']) as
      | { name_ar: string | null; name_en: string | null }
      | null;
    const list = out.get(r['doctor_id'] as string) ?? [];
    list.push({
      id: r['id'] as string,
      name_ar: r['name_ar'] as string,
      name_en: (r['name_en'] as string | null) ?? null,
      address_ar: (r['address_ar'] as string | null) ?? null,
      address_en: (r['address_en'] as string | null) ?? null,
      area_ar: (r['area_ar'] as string | null) ?? null,
      governorate_ar: gov?.name_ar ?? null,
      governorate_en: gov?.name_en ?? null,
      lat: r['lat'] != null ? Number(r['lat']) : null,
      lng: r['lng'] != null ? Number(r['lng']) : null,
      fee_egp: r['visit_fee_egp'] != null ? Number(r['visit_fee_egp']) : null,
      is_main: r['is_main'] === true,
    });
    out.set(r['doctor_id'] as string, list);
  }
  return out;
}

/**
 * Which of the doctor's places a facility's page may offer:
 *  - places linked to it: the active ones (none, if they are all turned off);
 *  - none linked to it but some linked to other facilities: the unlinked ones;
 *  - no links at all: null, meaning every slot, as before clinics existed.
 */
export async function placesAtFacility(
  supabase: SupabaseClient,
  doctorId: string,
  tenantId: string
): Promise<Set<string> | null> {
  const { data, error } = await supabase
    .from('doctor_locations')
    .select('id, tenant_id, is_active')
    .eq('doctor_id', doctorId);
  if (error) {
    // Better no times than another place's times.
    console.error('[booking/place] facility places failed:', error.message);
    return new Set();
  }
  const all = (data ?? []) as { id: string; tenant_id: string | null; is_active: boolean }[];
  if (all.every((p) => !p.tenant_id)) return null;
  const linked = all.filter((p) => p.tenant_id === tenantId);
  const here = linked.length ? linked : all.filter((p) => !p.tenant_id);
  return new Set(here.filter((p) => p.is_active).map((p) => p.id));
}

/**
 * The clinic (facility) a booking of this slot belongs to: the one that published
 * the slot, else the one the slot's place is linked to, else the doctor's own.
 * null = an independent doctor. Throws when it cannot be read, so that nothing is
 * booked that no clinic would see.
 */
export async function clinicOfSlot(supabase: SupabaseClient, slotId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from('doctor_availability')
    .select('tenant_id, doctor_locations:location_id ( tenant_id ), doctors:doctor_id ( tenant_id )')
    .eq('id', slotId)
    .maybeSingle();
  if (error) throw new Error(`clinic of slot: ${error.message}`);
  return clinicOfSlotRow(data as unknown as SlotClinics | null);
}

type Linked = { tenant_id: string | null } | null;
export interface SlotClinics {
  tenant_id: string | null;
  doctor_locations: Linked;
  doctors: Linked;
}

/** The same, for a slot already read with its place and doctor. */
export function clinicOfSlotRow(slot: SlotClinics | null): string | null {
  return slot?.tenant_id ?? slot?.doctor_locations?.tenant_id ?? slot?.doctors?.tenant_id ?? null;
}

/** Straight-line distance in km (haversine), to one decimal. */
export function kmBetween(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const a =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return Math.round(6371 * 2 * Math.asin(Math.sqrt(a)) * 10) / 10;
}

/** Valid lat/lng query parameters (Egypt-wide sanity box), else null. */
export function parsePoint(lat: string | null, lng: string | null): { lat: number; lng: number } | null {
  if (lat === null || lng === null || lat === '' || lng === '') return null;
  const la = Number(lat);
  const ln = Number(lng);
  if (!Number.isFinite(la) || !Number.isFinite(ln) || Math.abs(la) > 90 || Math.abs(ln) > 180) return null;
  return { lat: la, lng: ln };
}
