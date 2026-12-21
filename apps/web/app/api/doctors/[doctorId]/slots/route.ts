import { NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@triaji/shared/supabase';
import { fetchTimeOff, isSlotBlocked } from '@/lib/time-off';
import { floatingNow } from '@/lib/slots';
import { publicPlacesFor } from '@/lib/booking/place';

const ARABIC_DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'] as const;
const ARABIC_MONTHS = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
] as const;

interface AvailableSlot {
  id: string;
  slotDatetime: string;
  durationMinutes: number;
  dayAr: string;
  dateAr: string;
  timeAr: string;
  /** The clinic this slot is at (migration 095). */
  locationId: string | null;
}

function formatTimeAr(date: Date): string {
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const isPM = hours >= 12;
  const displayHour = hours === 0 ? 12 : hours > 12 ? hours - 12 : hours;
  const minuteStr = minutes > 0 ? `:${String(minutes).padStart(2, '0')}` : ':00';
  return `${displayHour}${minuteStr} ${isPM ? 'مساءً' : 'صباحاً'}`;
}

function formatSlot(row: { id: string; slot_datetime: string; duration_minutes: number; location_id: string | null }): AvailableSlot {
  const dt = new Date(row.slot_datetime);
  const dayIndex = dt.getDay();
  const monthIndex = dt.getMonth();

  return {
    id: row.id as string,
    slotDatetime: row.slot_datetime as string,
    durationMinutes: row.duration_minutes as number,
    dayAr: ARABIC_DAYS[dayIndex] ?? '',
    dateAr: `${dt.getDate()} ${ARABIC_MONTHS[monthIndex] ?? ''}`,
    timeAr: formatTimeAr(dt),
    locationId: row.location_id,
  };
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ doctorId: string }> }
) {
  const { doctorId } = await params;
  const searchParams = request.nextUrl.searchParams;
  const days = Math.min(Number(searchParams.get('days') ?? 14), 30);

  const supabase = createServerClient();

  // slot_datetime is a floating clinic wall clock, so "now" must be too —
  // a real UTC now would still offer slots that passed 2–3 hours ago.
  const now = floatingNow();
  const endDate = new Date(now);
  endDate.setDate(endDate.getDate() + days);

  const { data, error } = await supabase
    .from('doctor_availability')
    .select('id, slot_datetime, duration_minutes, location_id')
    .eq('doctor_id', doctorId)
    .eq('is_booked', false)
    .gte('slot_datetime', now.toISOString())
    .lte('slot_datetime', endDate.toISOString())
    .order('slot_datetime', { ascending: true });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Hide slots that fall inside the doctor's time off (they come back if the
  // day off is removed).
  const blocks = await fetchTimeOff(supabase, doctorId, now.toISOString(), endDate.toISOString());
  // Slots belong to one of the doctor's clinics; a turned-off clinic's slots
  // are not offered. A slot whose clinic was deleted counts as the main one.
  const places = (await publicPlacesFor(supabase, [doctorId])).get(doctorId) ?? [];
  const main = places.find((p) => p.is_main) ?? null;
  const placeOf = (id: string | null) => (id ? places.find((p) => p.id === id) ?? null : main);
  const rows = ((data ?? []) as { id: string; slot_datetime: string; duration_minutes: number; location_id: string | null }[])
    .filter((r) => places.length === 0 || placeOf(r.location_id))
    .map((r) => ({ ...r, location_id: places.length ? (placeOf(r.location_id)?.id ?? null) : r.location_id }));

  const slots: AvailableSlot[] = rows
    .filter((row) => !isSlotBlocked(row.slot_datetime, row.duration_minutes, blocks))
    .map((row) => formatSlot(row));

  // The clinics that have open slots, in the doctor's order (main first).
  const used = new Set(slots.map((s) => s.locationId));
  return NextResponse.json({ slots, places: places.filter((p) => used.has(p.id)) });
}
