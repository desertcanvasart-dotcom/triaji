/**
 * Doctor-portal session cookies, shared by the login route and the middleware.
 *
 * The access token is a Supabase JWT that expires after an hour; the refresh
 * token lasts longer. The middleware swaps an expired (or nearly expired)
 * access token for a fresh pair, so a doctor isn't signed out mid-shift —
 * previously nothing refreshed it, and the first page load after the hour
 * (often a language switch) bounced to the login page.
 *
 * Edge-safe: no Node APIs, only fetch and atob.
 */

export const ACCESS_COOKIE = 'sb-access-token';
export const REFRESH_COOKIE = 'sb-refresh-token';

const ACCESS_MAX_AGE = 60 * 60; // 1 hour, the JWT's own lifetime
const REFRESH_MAX_AGE = 60 * 60 * 24 * 7; // 7 days, renewed on every refresh

interface CookieWriter {
  set(name: string, value: string, options: Record<string, unknown>): unknown;
}

function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: process.env['NODE_ENV'] === 'production',
    sameSite: 'lax' as const,
    path: '/',
    maxAge,
  };
}

export function setDoctorSessionCookies(cookies: CookieWriter, accessToken: string, refreshToken: string): void {
  cookies.set(ACCESS_COOKIE, accessToken, cookieOptions(ACCESS_MAX_AGE));
  cookies.set(REFRESH_COOKIE, refreshToken, cookieOptions(REFRESH_MAX_AGE));
}

/** Seconds until the JWT expires; -1 when it can't be read. */
function secondsLeft(jwt: string): number {
  try {
    const payload = jwt.split('.')[1];
    if (!payload) return -1;
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    const exp = (JSON.parse(json) as { exp?: number }).exp;
    return typeof exp === 'number' ? exp - Math.floor(Date.now() / 1000) : -1;
  } catch {
    return -1;
  }
}

/** True when the access token is missing or has under a minute left. */
export function needsRefresh(accessToken: string | undefined): boolean {
  return !accessToken || secondsLeft(accessToken) < 60;
}

/** Trade a refresh token for a new session; null when Supabase refuses it. */
export async function refreshDoctorSession(
  refreshToken: string,
): Promise<{ accessToken: string; refreshToken: string } | null> {
  const url = process.env['NEXT_PUBLIC_SUPABASE_URL'];
  const anonKey = process.env['NEXT_PUBLIC_SUPABASE_ANON_KEY'];
  if (!url || !anonKey) return null;
  try {
    const res = await fetch(`${url}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: { apikey: anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: refreshToken }),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { access_token?: string; refresh_token?: string };
    if (!data.access_token || !data.refresh_token) return null;
    return { accessToken: data.access_token, refreshToken: data.refresh_token };
  } catch {
    return null;
  }
}
