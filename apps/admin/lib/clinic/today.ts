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
