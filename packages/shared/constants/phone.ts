/**
 * Patient phone numbers. The phone is what tells two patients with the same
 * name apart, so walk-in forms require one and store it in a single format.
 */

/** Egyptian mobile: 010 / 011 / 012 / 015 followed by 8 digits. */
const EG_MOBILE = /^01[0125]\d{8}$/;
/** Egyptian landline with its area code, e.g. 0223456789 (Cairo) or 034567890 (Alexandria). */
const EG_LANDLINE = /^0[2-9]\d{7,8}$/;

/** Digits only, with Arabic and Persian digits turned into 0-9 (never dropped). */
export function onlyDigits(raw: string): string {
  return raw
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/\D/g, '');
}

/**
 * Clean up a typed phone number and return it in local form (01xxxxxxxxx),
 * or null when it is not a valid Egyptian mobile or landline number.
 * Accepts spaces, dashes, Arabic digits and a +20 / 0020 / 20 prefix.
 */
export function normalizePatientPhone(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let digits = onlyDigits(raw);
  if (digits.startsWith('0020')) digits = digits.slice(4);
  else if (digits.startsWith('20') && digits.length >= 11) digits = digits.slice(2);
  if (!digits.startsWith('0')) digits = `0${digits}`;
  return EG_MOBILE.test(digits) || EG_LANDLINE.test(digits) ? digits : null;
}
