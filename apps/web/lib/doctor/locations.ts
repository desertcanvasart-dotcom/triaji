/**
 * عياداتي: the places where a doctor works (migration 094).
 *
 * The main place is kept in step with the old fields on `doctors` by database
 * triggers, so code here never writes those fields itself.
 */

import type { SupabaseClient } from '@supabase/supabase-js';

export const MAX_LOCATIONS = 5;

/**
 * The prescription letterhead reads clinic name / address / phone from the
 * doctor's login (doctor_accounts). Keep it on the MAIN place until stage D
 * prints each visit's own place. Never fails the request.
 */
export async function syncLetterhead(supabase: SupabaseClient, doctorId: string): Promise<void> {
  const { data: main } = await supabase
    .from('doctor_locations')
    .select('name_ar, name_en, address_ar, address_en, phone')
    .eq('doctor_id', doctorId)
    .eq('is_main', true)
    .maybeSingle();
  if (!main) return;
  const { error } = await supabase
    .from('doctor_accounts')
    .update({
      clinic_name_ar: main.name_ar,
      clinic_name_en: main.name_en,
      clinic_address_ar: main.address_ar,
      clinic_address_en: main.address_en,
      clinic_phone: main.phone,
    })
    .eq('doctor_id', doctorId);
  if (error) console.error('[doctor/locations] letterhead not updated:', error.message);
}

export const LOCATION_COLUMNS =
  'id, tenant_id, name_ar, name_en, address_ar, address_en, phone, governorate_id, area_ar, lat, lng, ' +
  'visit_fee_egp, follow_up_fee_egp, patients_per_slot, hours, is_main, is_active, sort_order, updated_at';

export interface DayHours {
  from: string;
  to: string;
}

/** Day 0 = Sunday … 6 = Saturday; a missing day is closed. */
export type WeekHours = Partial<Record<'0' | '1' | '2' | '3' | '4' | '5' | '6', DayHours>>;

export interface DoctorLocation {
  id: string;
  tenant_id: string | null;
  name_ar: string;
  name_en: string | null;
  address_ar: string | null;
  address_en: string | null;
  phone: string | null;
  governorate_id: string | null;
  area_ar: string | null;
  lat: number | null;
  lng: number | null;
  visit_fee_egp: number | null;
  follow_up_fee_egp: number | null;
  patients_per_slot: number;
  hours: WeekHours;
  is_main: boolean;
  is_active: boolean;
  sort_order: number;
  updated_at: string;
}

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type FieldError = 'name' | 'text' | 'phone' | 'governorate' | 'pin' | 'fee' | 'perSlot' | 'hours';

function text(v: unknown, max: number): string | null | undefined {
  if (v === null || v === undefined) return null;
  if (typeof v !== 'string') return undefined;
  const t = v.replace(/\s+/g, ' ').trim();
  if (t.length > max) return undefined;
  return t || null;
}

function money(v: unknown): number | null | undefined {
  if (v === null || v === '' || v === undefined) return null;
  const n = typeof v === 'string' ? Number(v) : v;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > 1_000_000) return undefined;
  return Math.round(n * 100) / 100;
}

export function cleanHours(v: unknown): WeekHours | undefined {
  if (v === null || v === undefined) return {};
  if (typeof v !== 'object' || Array.isArray(v)) return undefined;
  const out: WeekHours = {};
  for (const [day, range] of Object.entries(v as Record<string, unknown>)) {
    if (!/^[0-6]$/.test(day)) return undefined;
    if (range === null) continue;
    const r = range as Record<string, unknown>;
    if (typeof r !== 'object' || typeof r['from'] !== 'string' || typeof r['to'] !== 'string') return undefined;
    if (!TIME_RE.test(r['from']) || !TIME_RE.test(r['to']) || r['from'] >= r['to']) return undefined;
    out[day as keyof WeekHours] = { from: r['from'], to: r['to'] };
  }
  return out;
}

/**
 * Check and tidy the editable fields of a place. `partial` = an edit (keys
 * left out keep their value); otherwise a new place (name required).
 */
export function cleanLocation(
  body: Record<string, unknown>,
  partial: boolean
): { ok: true; row: Record<string, unknown> } | { ok: false; error: FieldError } {
  const row: Record<string, unknown> = {};
  const has = (k: string) => k in body;

  if (!partial || has('name_ar')) {
    const n = text(body['name_ar'], 80);
    if (!n) return { ok: false, error: 'name' };
    row['name_ar'] = n;
  }
  for (const [k, max] of [
    ['name_en', 80],
    ['address_ar', 300],
    ['address_en', 300],
    ['area_ar', 80],
  ] as const) {
    if (!partial || has(k)) {
      const t = text(body[k], max);
      if (t === undefined) return { ok: false, error: 'text' };
      row[k] = t;
    }
  }
  if (!partial || has('phone')) {
    const p = text(body['phone'], 30);
    if (p === undefined || (p !== null && !/^\+?[\d\s-]{6,30}$/.test(p))) return { ok: false, error: 'phone' };
    row['phone'] = p;
  }
  if (!partial || has('governorate_id')) {
    const g = body['governorate_id'];
    if (g !== null && g !== undefined && g !== '' && (typeof g !== 'string' || !UUID_RE.test(g))) {
      return { ok: false, error: 'governorate' };
    }
    row['governorate_id'] = g || null;
  }
  if (!partial || has('lat') || has('lng')) {
    const lat = body['lat'];
    const lng = body['lng'];
    const empty = (x: unknown) => x === null || x === undefined || x === '';
    if (empty(lat) && empty(lng)) {
      row['lat'] = null;
      row['lng'] = null;
    } else {
      const a = Number(lat);
      const b = Number(lng);
      if (!Number.isFinite(a) || !Number.isFinite(b) || a < -90 || a > 90 || b < -180 || b > 180) {
        return { ok: false, error: 'pin' };
      }
      row['lat'] = Math.round(a * 1e6) / 1e6;
      row['lng'] = Math.round(b * 1e6) / 1e6;
    }
  }
  for (const k of ['visit_fee_egp', 'follow_up_fee_egp'] as const) {
    if (!partial || has(k)) {
      const m = money(body[k]);
      if (m === undefined) return { ok: false, error: 'fee' };
      row[k] = m;
    }
  }
  if (!partial || has('patients_per_slot')) {
    const n = body['patients_per_slot'] ?? 1;
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > 5) return { ok: false, error: 'perSlot' };
    row['patients_per_slot'] = n;
  }
  if (!partial || has('hours')) {
    const h = cleanHours(body['hours']);
    if (h === undefined) return { ok: false, error: 'hours' };
    row['hours'] = h;
  }
  return { ok: true, row };
}

export const LOCATION_ERRORS: Record<FieldError | 'limit' | 'mainOff' | 'mainDelete' | 'hasSlots' | 'hasBookings' | 'facility' | 'notFound' | 'failed' | 'unauthorized', { ar: string; en: string }> = {
  name: { ar: 'اكتب اسم العيادة', en: 'Enter the clinic name' },
  text: { ar: 'فيه نص طويل قوي', en: 'One of the texts is too long' },
  phone: { ar: 'رقم التليفون مش صحيح', en: 'The phone number is not valid' },
  governorate: { ar: 'المحافظة مش صحيحة', en: 'The governorate is not valid' },
  pin: { ar: 'مكان العيادة على الخريطة مش صحيح', en: 'The map pin is not valid' },
  fee: { ar: 'السعر مش صحيح', en: 'The price is not valid' },
  perSlot: { ar: 'عدد المرضى في الموعد من ١ لـ ٥', en: 'Patients per slot is 1 to 5' },
  hours: { ar: 'مواعيد العمل مش صحيحة (البداية قبل النهاية)', en: 'Working hours are not valid (start before end)' },
  limit: { ar: `تقدر تضيف لحد ${MAX_LOCATIONS} عيادات`, en: `You can add up to ${MAX_LOCATIONS} clinics` },
  mainOff: { ar: 'العيادة الرئيسية مينفعش تتقفل. اختار عيادة تانية رئيسية الأول.', en: 'The main clinic cannot be turned off. Make another one main first.' },
  mainDelete: { ar: 'العيادة الرئيسية مينفعش تتمسح. اختار عيادة تانية رئيسية الأول.', en: 'The main clinic cannot be deleted. Make another one main first.' },
  hasSlots: {
    ar: 'العيادة دي ليها مواعيد جاية. امسح مواعيدها من «مواعيدي المتاحة» الأول.',
    en: 'This clinic has upcoming slots. Remove them in “My availability” first.',
  },
  hasBookings: {
    ar: 'العيادة دي عليها حجوزات، فمينفعش تتمسح. تقدر توقفها بدل كده.',
    en: 'This clinic has bookings, so it cannot be deleted. You can turn it off instead.',
  },
  facility: { ar: 'مش مسجّل في المنشأة دي', en: 'You do not belong to that facility' },
  notFound: { ar: 'العيادة مش موجودة', en: 'Clinic not found' },
  failed: { ar: 'حصل خطأ، حاول تاني', en: 'Something went wrong, please try again' },
  unauthorized: { ar: 'سجّل دخولك الأول', en: 'Please sign in' },
};

// ─── Stage B: slots belong to a place (migration 095) ──────────────────────

export interface PlaceBrief {
  id: string;
  name_ar: string;
  name_en: string | null;
  is_main: boolean;
  is_active: boolean;
  patients_per_slot: number;
}

/** The doctor's places, main first. */
export async function doctorPlaces(supabase: SupabaseClient, doctorId: string): Promise<PlaceBrief[]> {
  const { data } = await supabase
    .from('doctor_locations')
    .select('id, name_ar, name_en, is_main, is_active, patients_per_slot')
    .eq('doctor_id', doctorId)
    .order('is_main', { ascending: false })
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });
  return (data ?? []) as PlaceBrief[];
}

/**
 * The place a new slot goes to: the one asked for (must be the doctor's own
 * and turned on), else the main place. null = the asked-for place is not valid.
 */
export function pickPlace(places: PlaceBrief[], asked: unknown): PlaceBrief | null {
  if (asked === undefined || asked === null || asked === '') return places.find((p) => p.is_main) ?? null;
  if (typeof asked !== 'string') return null;
  const p = places.find((x) => x.id === asked);
  return p && p.is_active ? p : null;
}

/**
 * Re-mark a place's future slots after its patients-per-slot changed: full =
 * holds at least `capacity` live bookings. Slots with no place (their place was
 * deleted) count as the main place's. Bookings are never touched.
 */
export async function remarkPlaceSlots(
  supabase: SupabaseClient,
  doctorId: string,
  place: { id: string; is_main: boolean },
  capacity: number
): Promise<{ reopened: number; closed: number }> {
  let q = supabase
    .from('doctor_availability')
    .select('id, is_booked')
    .eq('doctor_id', doctorId)
    .gte('slot_datetime', new Date().toISOString())
    .limit(5000);
  q = place.is_main ? q.or(`location_id.eq.${place.id},location_id.is.null`) : q.eq('location_id', place.id);
  const { data: slots, error } = await q;
  if (error) throw new Error(error.message);

  const ids = (slots ?? []).map((s) => s.id as string);
  const count = new Map<string, number>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data: rows, error: bErr } = await supabase
      .from('bookings')
      .select('slot_id')
      .in('slot_id', ids.slice(i, i + 200))
      .neq('status', 'cancelled');
    if (bErr) throw new Error(bErr.message);
    for (const r of rows ?? []) count.set(r.slot_id as string, (count.get(r.slot_id as string) ?? 0) + 1);
  }
  const open: string[] = [];
  const full: string[] = [];
  for (const s of slots ?? []) {
    const shouldBeFull = (count.get(s.id as string) ?? 0) >= capacity;
    if (shouldBeFull && !s.is_booked) full.push(s.id as string);
    if (!shouldBeFull && s.is_booked) open.push(s.id as string);
  }
  for (const [list, value] of [
    [open, false],
    [full, true],
  ] as const) {
    for (let i = 0; i < list.length; i += 200) {
      const { error: uErr } = await supabase
        .from('doctor_availability')
        .update({ is_booked: value })
        .in('id', list.slice(i, i + 200));
      if (uErr) throw new Error(uErr.message);
    }
  }
  return { reopened: open.length, closed: full.length };
}

/** Future slots at a place (for "can it be turned off / deleted"). */
export async function placeFutureSlots(supabase: SupabaseClient, placeId: string): Promise<number> {
  const { count } = await supabase
    .from('doctor_availability')
    .select('id', { count: 'exact', head: true })
    .eq('location_id', placeId)
    .gte('slot_datetime', new Date().toISOString());
  return count ?? 0;
}
