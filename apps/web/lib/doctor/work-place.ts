/**
 * "I'm at" — which of the doctor's clinics the working day is at (batch 4,
 * stage D). The portal sends the chosen place as `location`; without one (or
 * with a stale one) the day picks itself: the clinic holding most of today's
 * slots, else the main clinic.
 *
 * With only one active clinic nothing is filtered, so single-clinic doctors
 * see exactly what they saw before.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

export interface WorkPlace {
  id: string;
  name_ar: string;
  name_en: string | null;
  address_ar: string | null;
  area_ar: string | null;
  phone: string | null;
  tenant_id: string | null;
  visit_fee_egp: number | null;
  follow_up_fee_egp: number | null;
  is_main: boolean;
}

export interface WorkDay {
  /** The clinic the day is at; null only when the doctor has no clinic row. */
  place: WorkPlace | null;
  /** Active clinics, main first — the switcher's choices. */
  places: Pick<WorkPlace, 'id' | 'name_ar' | 'name_en' | 'is_main'>[];
  /** False with a single clinic: callers then filter nothing. */
  several: boolean;
  /** The clinic holding most of today's slots; null when there are none today. */
  today_place_id: string | null;
}

const COLUMNS =
  'id, name_ar, name_en, address_ar, area_ar, phone, tenant_id, visit_fee_egp, follow_up_fee_egp, is_main, sort_order';

function toPlace(r: Record<string, unknown>): WorkPlace {
  const n = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));
  return {
    id: r['id'] as string,
    name_ar: r['name_ar'] as string,
    name_en: (r['name_en'] as string | null) ?? null,
    address_ar: (r['address_ar'] as string | null) ?? null,
    area_ar: (r['area_ar'] as string | null) ?? null,
    phone: (r['phone'] as string | null) ?? null,
    tenant_id: (r['tenant_id'] as string | null) ?? null,
    visit_fee_egp: n(r['visit_fee_egp']),
    follow_up_fee_egp: n(r['follow_up_fee_egp']),
    is_main: r['is_main'] === true,
  };
}

/** `day` is the floating clinic date (YYYY-MM-DD) the slots are stored in. */
export async function workDay(
  supabase: SupabaseClient,
  doctorId: string,
  asked: string | null | undefined,
  day: string
): Promise<WorkDay> {
  const { data } = await supabase
    .from('doctor_locations')
    .select(COLUMNS)
    .eq('doctor_id', doctorId)
    .eq('is_active', true)
    .order('is_main', { ascending: false })
    .order('sort_order', { ascending: true });
  const places = ((data ?? []) as Record<string, unknown>[]).map(toPlace);
  const main = places.find((p) => p.is_main) ?? places[0] ?? null;
  const brief = places.map((p) => ({ id: p.id, name_ar: p.name_ar, name_en: p.name_en, is_main: p.is_main }));

  if (places.length <= 1) {
    return { place: main, places: brief, several: false, today_place_id: main?.id ?? null };
  }

  // Where today's slots are: the clinic with most of them.
  const next = new Date(`${day}T00:00:00.000Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  const { data: slots } = await supabase
    .from('doctor_availability')
    .select('location_id')
    .eq('doctor_id', doctorId)
    .gte('slot_datetime', `${day}T00:00:00.000Z`)
    .lt('slot_datetime', next.toISOString());
  const count = new Map<string, number>();
  for (const s of slots ?? []) {
    const id = (s.location_id as string | null) ?? main?.id;
    if (id) count.set(id, (count.get(id) ?? 0) + 1);
  }
  let todayId = main?.id ?? null;
  let most = 0;
  for (const p of places) {
    const c = count.get(p.id) ?? 0;
    if (c > most) {
      most = c;
      todayId = p.id;
    }
  }

  const chosen = (asked && places.find((p) => p.id === asked)) || places.find((p) => p.id === todayId) || main;
  return { place: chosen, places: brief, several: true, today_place_id: most > 0 ? todayId : null };
}

/**
 * Narrow a query on a table with `location_id` to the day's clinic. Rows with
 * no place (their clinic was deleted) count as the main clinic's.
 */
/** What onlyAt/isAt need: a WorkDay, a clinic link or a report filter. */
export interface PlaceFilter {
  several: boolean;
  place: { id: string; is_main: boolean } | null;
}

export const EVERY_PLACE: PlaceFilter = { several: false, place: null };

export interface NamedPlace {
  id: string;
  name_ar: string;
  name_en: string | null;
  is_main: boolean;
}

/** The clinic a signed link is for; null when it was deleted or turned off. */
export async function linkPlace(supabase: SupabaseClient, doctorId: string, placeId: string): Promise<NamedPlace | null> {
  const { data, error } = await supabase
    .from('doctor_locations')
    .select('id, name_ar, name_en, is_main')
    .eq('id', placeId)
    .eq('doctor_id', doctorId)
    .eq('is_active', true)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as NamedPlace | null) ?? null;
}

/** A queue entry's clinic name — only for a doctor with several, else null. */
export async function placeNameIfSeveral(
  supabase: SupabaseClient,
  doctorId: string,
  placeId: string | null | undefined
): Promise<{ ar: string | null; en: string | null } | null> {
  if (!placeId) return null;
  const { data } = await supabase
    .from('doctor_locations')
    .select('id, name_ar, name_en')
    .eq('doctor_id', doctorId)
    .eq('is_active', true);
  const p = (data ?? []).length > 1 ? (data ?? []).find((x) => x.id === placeId) : null;
  return p ? { ar: p.name_ar as string, en: (p.name_en as string | null) ?? null } : null;
}

interface Filterable {
  eq(column: string, value: string): unknown;
  or(filter: string): unknown;
}

export function onlyAt<Q>(query: Q, wd: PlaceFilter): Q {
  if (!wd.several || !wd.place) return query;
  // Kept loose on purpose: Supabase's builder types are too deep to infer here.
  const q = query as unknown as Filterable;
  return (wd.place.is_main ? q.or(`location_id.eq.${wd.place.id},location_id.is.null`) : q.eq('location_id', wd.place.id)) as Q;
}

/** Does a row's location_id belong to the day's clinic? */
export function isAt(locationId: string | null | undefined, wd: PlaceFilter): boolean {
  if (!wd.several || !wd.place) return true;
  return locationId ? locationId === wd.place.id : wd.place.is_main;
}

/**
 * The clinic picker on the reports: every clinic, turned-off ones included
 * (their history still counts). No choice = all clinics; a choice that is not
 * the doctor's gives null, never a silently wider report.
 */
export async function reportPlaces(
  supabase: SupabaseClient,
  doctorId: string,
  asked: string | null
): Promise<{ at: PlaceFilter; places: NamedPlace[] } | null> {
  const { data, error } = await supabase
    .from('doctor_locations')
    .select('id, name_ar, name_en, is_main')
    .eq('doctor_id', doctorId)
    .order('is_main', { ascending: false })
    .order('sort_order', { ascending: true });
  if (error) throw new Error(error.message);
  const places = (data ?? []) as NamedPlace[];
  if (!asked) return { at: EVERY_PLACE, places };
  const place = places.find((p) => p.id === asked);
  return place ? { at: { several: true, place }, places } : null;
}
