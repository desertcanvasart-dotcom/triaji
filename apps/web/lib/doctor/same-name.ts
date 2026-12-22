/** Letters people write either way in Arabic names, and extra spaces, set aside. */
function plain(name: string): string {
  return name
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/**
 * Could these be the same person? "أحمد محمود" and "احمد محمود علي" could: one
 * is the start of the other. No name on record counts as a match.
 */
export function samePersonName(given: string, onRecord: string | null | undefined): boolean {
  if (!onRecord?.trim()) return true;
  const a = plain(given).split(' ');
  const b = plain(onRecord).split(' ');
  const n = Math.min(a.length, b.length);
  return a.slice(0, n).join(' ') === b.slice(0, n).join(' ');
}
