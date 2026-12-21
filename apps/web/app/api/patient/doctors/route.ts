import { NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@triaji/shared/supabase';
import { getAuthenticatedPatient } from '@/lib/auth/get-patient';
import { fetchTimeOff, isSlotBlocked } from '@/lib/time-off';
import { kmBetween, parsePoint, publicPlacesFor } from '@/lib/booking/place';
import { floatingNow } from '@/lib/slots';

export const dynamic = 'force-dynamic';

/**
 * GET /api/patient/doctors?q=&locale=&lat=&lng=
 *
 * Doctors a signed-in patient can book straight away, without going through
 * triage: active doctors who have at least one open appointment in the next
 * 30 days. `q` filters by doctor, specialty or clinic name.
 *
 * With the patient's `lat`/`lng`, each doctor carries the distance to their
 * nearest clinic with a pin (`distance_km`, `nearest_place_id`) and the list
 * is ordered nearest first; doctors without any pinned clinic come last.
 * The location is used for this answer only and is not stored.
 */

const DAYS_AHEAD = 30;
const MAX_SLOTS = 3000;
const MAX_DOCTORS = 60;

interface DoctorRow {
  id: string;
  name_ar: string | null;
  name_en: string | null;
  title_ar: string | null;
  clinic_address_ar: string | null;
  consultation_fee_egp: number | string | null;
  photo_url: string | null;
  tenant_id: string | null;
  available_for_booking: boolean | null;
  specialties: { name_ar: string | null; name_en: string | null } | { name_ar: string | null; name_en: string | null }[] | null;
  tenants: { name_ar: string | null; name_en: string | null } | { name_ar: string | null; name_en: string | null }[] | null;
}

const one = <T,>(v: T | T[] | null): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);
const fold = (s: string) =>
  s
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .trim();

export async function GET(request: NextRequest) {
  const locale = request.nextUrl.searchParams.get('locale') === 'en' ? 'en' : 'ar';
  const patient = await getAuthenticatedPatient();
  if (!patient) {
    return NextResponse.json({ error: locale === 'en' ? 'Please sign in' : 'سجّل دخولك الأول' }, { status: 401 });
  }

  try {
    const supabase = createServerClient();
    const now = floatingNow();
    const end = new Date(now);
    end.setDate(end.getDate() + DAYS_AHEAD);

    const { data: slots, error: slotsError } = await supabase
      .from('doctor_availability')
      .select('doctor_id, slot_datetime, duration_minutes')
      .eq('is_booked', false)
      .gte('slot_datetime', now.toISOString())
      .lte('slot_datetime', end.toISOString())
      .order('slot_datetime', { ascending: true })
      .limit(MAX_SLOTS);
    if (slotsError) throw new Error(slotsError.message);

    const byDoctor = new Map<string, { at: string; minutes: number }[]>();
    for (const s of slots ?? []) {
      const list = byDoctor.get(s.doctor_id as string) ?? [];
      list.push({ at: s.slot_datetime as string, minutes: (s.duration_minutes as number | null) ?? 30 });
      byDoctor.set(s.doctor_id as string, list);
    }
    if (byDoctor.size === 0) return NextResponse.json({ doctors: [] });

    const { data: rows, error } = await supabase
      .from('doctors')
      .select(
        'id, name_ar, name_en, title_ar, clinic_address_ar, consultation_fee_egp, photo_url, tenant_id, available_for_booking, specialties:specialty_id ( name_ar, name_en ), tenants:tenant_id ( name_ar, name_en )'
      )
      .in('id', [...byDoctor.keys()])
      .eq('is_active', true);
    if (error) throw new Error(error.message);

    const q = fold(request.nextUrl.searchParams.get('q') ?? '');
    const here = parsePoint(request.nextUrl.searchParams.get('lat'), request.nextUrl.searchParams.get('lng'));
    const candidates = ((rows ?? []) as unknown as DoctorRow[]).filter((d) => d.available_for_booking !== false);
    // Days off hide slots that are still marked open.
    const timeOff = new Map(
      await Promise.all(
        candidates.map(
          async (d) => [d.id, await fetchTimeOff(supabase, d.id, now.toISOString(), end.toISOString())] as const
        )
      )
    );

    // Each doctor's active clinics (migration 094), for the list and search.
    const placesByDoctor = await publicPlacesFor(supabase, candidates.map((d) => d.id));

    const doctors = [];
    for (const d of candidates) {
      const places = placesByDoctor.get(d.id) ?? [];
      const specialty = one(d.specialties);
      const clinic = one(d.tenants);
      if (q) {
        const haystack = fold(
          [
            d.name_ar,
            d.name_en,
            specialty?.name_ar,
            specialty?.name_en,
            clinic?.name_ar,
            clinic?.name_en,
            ...places.flatMap((p) => [p.name_ar, p.name_en, p.area_ar, p.governorate_ar, p.governorate_en]),
          ]
            .filter(Boolean)
            .join(' ')
        );
        if (!haystack.includes(q)) continue;
      }
      const blocks = timeOff.get(d.id) ?? [];
      const open = (byDoctor.get(d.id) ?? []).filter((s) => !isSlotBlocked(s.at, s.minutes, blocks)).map((s) => s.at);
      const nextSlot = open[0];
      if (!nextSlot) continue;
      // Nearest clinic with a pin, when the patient shared their location.
      let nearest: { id: string; km: number } | null = null;
      if (here) {
        for (const p of places) {
          if (p.lat === null || p.lng === null) continue;
          const km = kmBetween(here.lat, here.lng, p.lat, p.lng);
          if (!nearest || km < nearest.km) nearest = { id: p.id, km };
        }
      }
      doctors.push({
        id: d.id,
        name_ar: d.name_ar ?? '',
        name_en: d.name_en,
        title_ar: d.title_ar,
        specialty_ar: specialty?.name_ar ?? null,
        specialty_en: specialty?.name_en ?? null,
        clinic_ar: clinic?.name_ar ?? null,
        clinic_en: clinic?.name_en ?? null,
        address_ar: d.clinic_address_ar,
        fee_egp: d.consultation_fee_egp != null ? Number(d.consultation_fee_egp) : null,
        places,
        photo_url: d.photo_url,
        next_slot: nextSlot,
        open_slots: open.length,
        distance_km: nearest?.km ?? null,
        nearest_place_id: nearest?.id ?? null,
      });
      // With a location every candidate is ranked first, then capped, so a
      // near doctor is never cut before sorting.
      if (!here && doctors.length >= MAX_DOCTORS) break;
    }
    doctors.sort((a, b) =>
      here
        ? (a.distance_km ?? Infinity) - (b.distance_km ?? Infinity) || a.next_slot.localeCompare(b.next_slot)
        : a.next_slot.localeCompare(b.next_slot)
    );
    doctors.splice(MAX_DOCTORS);

    return NextResponse.json({ doctors });
  } catch (err) {
    console.error('[patient/doctors] failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: locale === 'en' ? 'Could not load doctors' : 'تعذّر تحميل الأطباء' }, { status: 500 });
  }
}
