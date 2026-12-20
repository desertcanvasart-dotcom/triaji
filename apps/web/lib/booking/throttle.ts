import type { NextRequest } from 'next/server';
import { redis } from '@/lib/cache/redis';

/**
 * Throttle for the unauthenticated booking routes.
 *
 * POST /api/booking is called by guests (the chat flow and the embeddable
 * widget on third-party sites), so it cannot require a sign-in. Without a
 * limit a script could empty a doctor's schedule or make us message strangers'
 * phones. Same fixed-window approach as the public clinic page's route
 * (app/api/clinics/[tenantId]/book).
 */

const WINDOW_SECONDS = 10 * 60;

export interface BookingLimits {
  /** Attempts per client IP per window. Higher than per-phone: clinics and offices share one address. */
  perIp: number;
  /** Attempts per phone number per window. */
  perPhone: number;
}

export const TRIAGE_BOOKING_LIMITS: BookingLimits = { perIp: 10, perPhone: 3 };

export function clientIp(request: NextRequest): string {
  return request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
}

/** Fixed-window counter; false once `limit` attempts were already made in the window. */
async function withinLimit(key: string, limit: number): Promise<boolean> {
  const current = Number((await redis.get<string | number>(key)) ?? 0);
  if (current >= limit) return false;
  await redis.set(key, String(current + 1), { ex: WINDOW_SECONDS });
  return true;
}

/**
 * True when this attempt may proceed. Counts the attempt.
 * Fails open: if the counter store is unreachable, patients can still book.
 */
export async function allowBookingAttempt(
  scope: string,
  request: NextRequest,
  phone: string,
  limits: BookingLimits = TRIAGE_BOOKING_LIMITS
): Promise<boolean> {
  try {
    if (!(await withinLimit(`${scope}:ip:${clientIp(request)}`, limits.perIp))) return false;
    return await withinLimit(`${scope}:phone:${phone}`, limits.perPhone);
  } catch (err) {
    console.error('[booking throttle] counter unavailable:', err instanceof Error ? err.message : err);
    return true;
  }
}
