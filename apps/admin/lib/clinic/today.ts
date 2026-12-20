/**
 * "Today" for the clinic panel, as a YYYY-MM-DD date in Egypt.
 *
 * `new Date().toISOString()` and Postgres `CURRENT_DATE` are both UTC, which is
 * two or three hours behind Cairo: after midnight they still say yesterday, so
 * queue entries and invoices were filed under the previous day and the screens
 * looked at the wrong one. The doctor portal already uses the Cairo day; this
 * keeps the clinic panel on the same calendar. Pure, so it is safe on the
 * server and in the browser.
 */

const CAIRO_DAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Cairo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Today's date in Cairo, e.g. "2026-12-20". */
export function clinicToday(now: Date = new Date()): string {
  return CAIRO_DAY.format(now);
}

/** The Cairo date `days` days before today. */
export function clinicDaysAgo(days: number, now: Date = new Date()): string {
  const [y, m, d] = clinicToday(now).split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d - days)).toISOString().slice(0, 10);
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
 * The clinic's current wall clock as a floating naive-Z instant, comparable
 * with appointment_datetime / slot_datetime (stored the same way). Comparing
 * those with a real `new Date()` is off by 2–3 hours.
 */
export function clinicNowFloating(now: Date = new Date()): Date {
  const p: Record<string, number> = {};
  for (const part of CAIRO_PARTS.formatToParts(now)) {
    if (part.type !== 'literal') p[part.type] = Number(part.value);
  }
  return new Date(
    Date.UTC(p.year ?? 0, (p.month ?? 1) - 1, p.day ?? 1, p.hour ?? 0, p.minute ?? 0, p.second ?? 0),
  );
}
