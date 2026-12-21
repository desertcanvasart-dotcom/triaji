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

export function createDisplayToken(doctorId: string): string {
  return create('display', doctorId);
}

/** The doctor id a token was issued for, or null when it doesn't verify. */
export function verifyDisplayToken(token: string): string | null {
  return verify('display', token);
}

/** The self check-in kiosk link for one doctor. */
export function createCheckinToken(doctorId: string): string {
  return create('checkin', doctorId);
}

export function verifyCheckinToken(token: string): string | null {
  return verify('checkin', token);
}

/** A patient's queue ticket (one queue entry). */
export function createTicketToken(queueEntryId: string): string {
  return create('ticket', queueEntryId);
}

export function verifyTicketToken(token: string): string | null {
  return verify('ticket', token);
}
