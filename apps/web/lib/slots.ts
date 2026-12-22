/**
 * Slot-time helpers for the doctor availability manager (web/doctor portal).
 *
 * Mirrors apps/admin/lib/slots.ts: slot_datetime is a *floating* clinic-local
 * wall clock stored with a trailing `Z` and always displayed in UTC, so the
 * digits a doctor enters round-trip identically for every viewer. Keep this in
 * sync with the admin copy — see the "slot-datetime-floating-local" convention.
 */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export const DEFAULT_SLOT_DURATION_MIN = 30;

/** Widen a conflict query so any reasonable-duration neighbour is fetched. */
export const CONFLICT_WINDOW_MS = 4 * 60 * 60_000;

/** Combine a calendar date (YYYY-MM-DD) and wall-clock time (HH:MM). */
export function buildSlotDatetime(dateStr: string, timeStr: string): string | null {
  if (!DATE_RE.test(dateStr) || !TIME_RE.test(timeStr)) return null;
  return `${dateStr}T${timeStr}:00.000Z`;
}

/** Render a stored slot timestamp back to its clinic wall-clock time. */
export function formatSlotClock(iso: string, locale = 'en-US'): string {
  return new Date(iso).toLocaleTimeString(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'UTC',
  });
}

/** A slot's day and time in English: "Thursday 31 December", "5:00 PM". */
export function slotLabelsEn(iso: string): { day: string; time: string } {
  const at = new Date(iso);
  return {
    day: at.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).replace(',', ''),
    time: at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }),
  };
}

/** True when [aStart, aStart+aDur) and [bStart, bStart+bDur) overlap (ms + minutes). */
export function slotsOverlap(aStart: number, aDurMin: number, bStart: number, bDurMin: number): boolean {
  return aStart < bStart + bDurMin * 60_000 && bStart < aStart + aDurMin * 60_000;
}

const CAIRO_PARTS = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Cairo',
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

/**
 * The clinic's current wall clock (Cairo) as a floating naive-Z instant, so it
 * can be compared with slot_datetime / appointment_datetime, which are stored
 * the same way. Comparing those with a real `new Date()` is off by 2–3 hours.
 */
export function floatingNow(now: Date = new Date()): Date {
  const p: Record<string, number> = {};
  for (const part of CAIRO_PARTS.formatToParts(now)) {
    if (part.type !== 'literal') p[part.type] = Number(part.value);
  }
  return new Date(
    Date.UTC(p.year ?? 0, (p.month ?? 1) - 1, p.day ?? 1, p.hour ?? 0, p.minute ?? 0, p.second ?? 0),
  );
}
