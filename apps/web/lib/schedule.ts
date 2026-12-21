/**
 * Weekly schedule by appointment length: the start times that fit between
 * "from" and "to", one every `lengthMin`, leaving out any that would run into
 * the break. All times are clinic-local "HH:MM".
 */

export const MIN_LENGTH_MIN = 5;
export const MAX_LENGTH_MIN = 240;

export function toMinutes(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm ?? '');
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

export function fromMinutes(total: number): string {
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export function isValidLength(lengthMin: number): boolean {
  return Number.isInteger(lengthMin) && lengthMin >= MIN_LENGTH_MIN && lengthMin <= MAX_LENGTH_MIN;
}

/**
 * Start times from `from` up to the last one that still ends by `to`.
 * A slot that overlaps the break (if given) is skipped, and the next one
 * starts when the break ends. Empty when `to` is not after `from`.
 */
export function buildDayTimes(
  from: string,
  to: string,
  lengthMin: number,
  breakFrom?: string | null,
  breakTo?: string | null,
): string[] {
  const start = toMinutes(from);
  const end = toMinutes(to);
  if (start === null || end === null || end <= start || !isValidLength(lengthMin)) return [];

  const bFrom = breakFrom ? toMinutes(breakFrom) : null;
  const bTo = breakTo ? toMinutes(breakTo) : null;
  const hasBreak = bFrom !== null && bTo !== null && bTo > bFrom;

  const times: string[] = [];
  let t = start;
  while (t + lengthMin <= end) {
    if (hasBreak && t < bTo! && t + lengthMin > bFrom!) {
      // Runs into the break: the next one starts when the break ends.
      t = bTo!;
      continue;
    }
    times.push(fromMinutes(t));
    t += lengthMin;
  }
  return times;
}
