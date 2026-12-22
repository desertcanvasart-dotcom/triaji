/**
 * Signed public links.
 *
 * A clinic TV shows the doctor's queue without anyone signing in, so its URL
 * carries a token: `<id>.<hmac>` signed with a server secret. The same scheme
 * signs the self check-in kiosk link (per doctor) and each patient's queue
 * ticket (per queue entry). Every kind of link has its own purpose in the
 * signature, so one can never be used as another. A token can't be forged for
 * another id and reveals nothing beyond that id. Setting DISPLAY_TOKEN_SECRET
 * (falls back to the service-role key) and changing it invalidates every link.
 */

import { createHmac, timingSafeEqual } from 'node:crypto';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Purpose = 'display' | 'checkin' | 'ticket';

function secret(): string {
  const value = process.env['DISPLAY_TOKEN_SECRET'] || process.env['SUPABASE_SERVICE_ROLE_KEY'];
  if (!value) throw new Error('DISPLAY_TOKEN_SECRET (or SUPABASE_SERVICE_ROLE_KEY) must be set');
  return value;
}

function signature(purpose: Purpose, id: string): string {
  return createHmac('sha256', secret()).update(`${purpose}:${id}`).digest('base64url').slice(0, 22);
}

function create(purpose: Purpose, id: string): string {
  return `${id}.${signature(purpose, id)}`;
}

function verify(purpose: Purpose, token: string): string | null {
  const [id, sig] = token.split('.');
  if (!id || !sig || !UUID_RE.test(id)) return null;
  const expected = Buffer.from(signature(purpose, id));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  return id;
}

/**
 * A doctor link, optionally for one of their clinics: `<doctor>.<hmac>` or
 * `<doctor>.<hmac>.<clinic>`, where the signature covers both ids. Links made
 * before clinics existed keep working and mean every clinic.
 */
export interface DoctorLink {
  doctorId: string;
  placeId: string | null;
}

function createDoctorLink(purpose: 'display' | 'checkin', doctorId: string, placeId?: string | null): string {
  if (!placeId) return create(purpose, doctorId);
  return `${doctorId}.${signature(purpose, `${doctorId}:${placeId}`)}.${placeId}`;
}

function verifyDoctorLink(purpose: 'display' | 'checkin', token: string): DoctorLink | null {
  const parts = token.split('.');
  if (parts.length === 2) {
    const doctorId = verify(purpose, token);
    return doctorId ? { doctorId, placeId: null } : null;
  }
  const [doctorId, sig, placeId] = parts;
  if (parts.length !== 3 || !doctorId || !sig || !placeId || !UUID_RE.test(doctorId) || !UUID_RE.test(placeId)) return null;
  const expected = Buffer.from(signature(purpose, `${doctorId}:${placeId}`));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  return { doctorId, placeId };
}

export function createDisplayToken(doctorId: string, placeId?: string | null): string {
  return createDoctorLink('display', doctorId, placeId);
}

/** The doctor (and clinic) a token was issued for, or null when it doesn't verify. */
export function verifyDisplayToken(token: string): DoctorLink | null {
  return verifyDoctorLink('display', token);
}

/** The self check-in kiosk link for one doctor (at one clinic, when given). */
export function createCheckinToken(doctorId: string, placeId?: string | null): string {
  return createDoctorLink('checkin', doctorId, placeId);
}

export function verifyCheckinToken(token: string): DoctorLink | null {
  return verifyDoctorLink('checkin', token);
}

/** A patient's queue ticket (one queue entry). */
export function createTicketToken(queueEntryId: string): string {
  return create('ticket', queueEntryId);
}

export function verifyTicketToken(token: string): string | null {
  return verify('ticket', token);
}
