/**
 * How many patients the clinic's hours hold, from the minutes each one takes.
 * Shown live in clinic Settings so the owner sees what a change means.
 */

export interface ClinicCapacity {
  /** Minutes the clinic is open in one day. */
  openMinutes: number;
  /** Hours run past midnight (e.g. 18:00 → 02:00). */
  overnight: boolean;
  perHour: number;
  perDay: number;
  perWeek: number;
}

function toMinutes(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm ?? '');
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/** null when the hours or the minutes per patient cannot give a number. */
export function clinicCapacity(
  openingTime: string,
  closingTime: string,
  workingDays: number,
  minutesPerPatient: number,
): ClinicCapacity | null {
  const open = toMinutes(openingTime);
  const close = toMinutes(closingTime);
  if (open === null || close === null || open === close) return null;
  if (!(minutesPerPatient > 0)) return null;

  const overnight = close < open;
  const openMinutes = overnight ? close + 24 * 60 - open : close - open;
  const perDay = Math.floor(openMinutes / minutesPerPatient);

  return {
    openMinutes,
    overnight,
    perHour: Math.round((60 / minutesPerPatient) * 10) / 10,
    perDay,
    perWeek: perDay * Math.max(0, workingDays),
  };
}
