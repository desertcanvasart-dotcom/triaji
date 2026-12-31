import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { publicPage, SITE_ORIGIN } from './lib/seo';
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  needsRefresh,
  refreshDoctorSession,
  setDoctorSessionCookies,
} from './lib/doctor-session';

const SUPPORTED_LOCALES = ['ar', 'en'] as const;
type Locale = (typeof SUPPORTED_LOCALES)[number];

/** Routes that the embedded widget calls cross-origin */
const WIDGET_API_ROUTES = [
  '/api/embed',
  '/api/session',
  '/api/chat',
  '/api/booking',
  '/api/doctors',
];

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Max-Age': '86400',
};

/** Doctor routes that require authentication */
const DOCTOR_PROTECTED_ROUTES = [
  '/ar/doctor/dashboard',
  '/en/doctor/dashboard',
  '/ar/doctor/today',
  '/en/doctor/today',
  '/ar/doctor/screen',
  '/en/doctor/screen',
  '/ar/doctor/calendar',
  '/en/doctor/calendar',
  '/ar/doctor/invoice',
  '/en/doctor/invoice',
  '/ar/doctor/reports',
  '/en/doctor/reports',
  '/ar/doctor/expenses',
  '/en/doctor/expenses',
  '/ar/doctor/insurance',
  '/en/doctor/insurance',
  '/ar/doctor/messages',
  '/en/doctor/messages',
  '/ar/doctor/patient-summaries',
  '/en/doctor/patient-summaries',
  '/ar/doctor/patients',
  '/en/doctor/patients',
  '/ar/doctor/assistants',
  '/en/doctor/assistants',
  '/ar/doctor/exam-fields',
  '/en/doctor/exam-fields',
  '/ar/doctor/visit-types',
  '/en/doctor/visit-types',
  '/ar/doctor/availability',
  '/en/doctor/availability',
  '/ar/doctor/consultation',
  '/en/doctor/consultation',
  '/ar/doctor/quick-intake',
  '/en/doctor/quick-intake',
  '/ar/doctor/facilities',
  '/en/doctor/facilities',
  '/ar/doctor/settings',
  '/en/doctor/settings',
  // Lab results with patient details; the page also checks it is the ordering doctor
  '/ar/doctor/results',
  '/en/doctor/results',
];

/** Doctor routes that only need login (any status) */
const DOCTOR_AUTH_ROUTES = [
  '/ar/doctor/pending',
  '/en/doctor/pending',
  // Document upload is exactly what a *pending* doctor needs, so it sits here
  // rather than behind the verified-only gate.
  '/ar/doctor/documents',
  '/en/doctor/documents',
];

function isWidgetRoute(pathname: string): boolean {
  return WIDGET_API_ROUTES.some((route) => pathname.startsWith(route));
}

function isDoctorProtectedRoute(pathname: string): boolean {
  return DOCTOR_PROTECTED_ROUTES.some((route) => pathname.startsWith(route));
}

function isDoctorAuthRoute(pathname: string): boolean {
  return DOCTOR_AUTH_ROUTES.some((route) => pathname.startsWith(route));
}

/**
 * Detect preferred language from:
 * 1. `lang` cookie (explicit user choice — highest priority)
 * 2. Accept-Language header (browser default)
 * 3. Default to Arabic
 */
function detectLocale(request: NextRequest): Locale {
  // 1. Check lang cookie
  const langCookie = request.cookies.get('lang')?.value;
  if (langCookie && SUPPORTED_LOCALES.includes(langCookie as Locale)) {
    return langCookie as Locale;
  }

  // 2. Check Accept-Language header
  const acceptLang = request.headers.get('accept-language') ?? '';
  if (acceptLang.startsWith('en')) {
    return 'en';
  }

  // 3. Default to Arabic
  return 'ar';
}

/**
 * The hostname the visitor typed. Production runs through server.js, which
 * hands Next a fixed hostname (0.0.0.0), so `request.nextUrl.hostname` is never
 * www/app there — read it from the headers the proxy forwards instead.
 */
function visitorHostname(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  const host = forwarded?.split(',')[0]?.trim().replace(/:\d+$/, '').toLowerCase();
  return host || request.nextUrl.hostname;
}

/** Doctor portal and its login/register pages, in either language. */
function isDoctorPage(pathname: string): boolean {
  return /^\/(ar|en)\/doctor(\/|$)/.test(pathname);
}

type RenewedSession = { accessToken: string; refreshToken: string } | null;

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  // Renew an expired doctor session before anything reads the cookie, and
  // hand the new token to this request as well as the browser. Doctors stayed
  // signed in for only an hour before: nothing ever used the refresh token.
  let renewed: RenewedSession = null;
  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;
  if (refreshToken && (isDoctorPage(pathname) || pathname.startsWith('/api/')) &&
      needsRefresh(request.cookies.get(ACCESS_COOKIE)?.value)) {
    renewed = await refreshDoctorSession(refreshToken);
    if (renewed) {
      request.cookies.set(ACCESS_COOKIE, renewed.accessToken);
      request.cookies.set(REFRESH_COOKIE, renewed.refreshToken);
    }
  }
  return handleRequest(request, renewed);
}

/** Everything but the session refresh; synchronous so it can be tested directly. */
export function handleRequest(request: NextRequest, renewed: RenewedSession = null) {
  const { pathname } = request.nextUrl;
  const hostname = visitorHostname(request);
  const isPublic = pathname === '/' || publicPage(pathname) !== null;
  const isStaticAsset = !pathname.startsWith('/api/') && /\.(avif|gif|ico|jpe?g|png|svg|webp|woff2?|ttf|css|js|map)$/.test(pathname);
  // One hostname per page, because the session cookie belongs to a single
  // hostname: a doctor signed in on one and sent to another looks signed out.
  // www moves entirely; app keeps its patient-facing clinical routes but hands
  // public pages and the doctor portal to the main site.
  if (['GET', 'HEAD'].includes(request.method) && !pathname.startsWith('/api/') && !isStaticAsset &&
      (hostname === 'www.doctortrio.online' ||
        (hostname === 'app.doctortrio.online' && (isPublic || isDoctorPage(pathname))))) {
    return NextResponse.redirect(new URL(pathname + request.nextUrl.search, SITE_ORIGIN), 308);
  }
  const response = routeRequest(request);
  if (renewed) setDoctorSessionCookies(response.cookies, renewed.accessToken, renewed.refreshToken);
  if (!isPublic && !isStaticAsset && pathname !== '/robots.txt' && pathname !== '/sitemap.xml' && !pathname.startsWith('/_next/')) {
    response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  }
  return response;
}

function routeRequest(request: NextRequest) {
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-site-locale', request.nextUrl.pathname.startsWith('/en') ? 'en' : 'ar');
  const next = () => NextResponse.next({ request: { headers: requestHeaders } });
  const { pathname } = request.nextUrl;

  // Handle CORS preflight for widget-facing API routes
  if (request.method === 'OPTIONS' && isWidgetRoute(pathname)) {
    return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
  }

  // Add CORS headers to widget-facing API responses
  if (pathname.startsWith('/api/') && isWidgetRoute(pathname)) {
    const response = next();
    for (const [key, value] of Object.entries(CORS_HEADERS)) {
      response.headers.set(key, value);
    }
    return response;
  }

  // Skip other API routes and static assets
  if (
    pathname.startsWith('/api/') ||
    pathname.startsWith('/_next/') ||
    pathname.startsWith('/favicon') ||
    pathname === '/analytics-frame' ||
    pathname.includes('.')
  ) {
    return next();
  }

  // Doctor protected routes — check for access token cookie
  if (isDoctorProtectedRoute(pathname) || isDoctorAuthRoute(pathname)) {
    const accessToken = request.cookies.get(ACCESS_COOKIE)?.value;
    if (!accessToken) {
      const url = request.nextUrl.clone();
      url.pathname = pathname.startsWith('/en/') ? '/en/doctor/login' : '/ar/doctor/login';
      url.search = '';
      return NextResponse.redirect(url);
    }
    // Actual verification_status check happens in the layout component
    // (middleware can't easily call Supabase to check doctor status)
    return next();
  }

  // Check if pathname already has a locale prefix
  const hasLocale = SUPPORTED_LOCALES.some(
    (locale) => pathname.startsWith(`/${locale}/`) || pathname === `/${locale}`
  );

  if (!hasLocale && pathname !== '/') {
    // Redirect to detected locale
    const locale = detectLocale(request);
    const url = request.nextUrl.clone();
    url.pathname = `/${locale}${pathname}`;
    return NextResponse.redirect(url);
  }

  // Legacy language links keep working, but translated homepages have stable URLs.
  if (pathname === '/') {
    const requested = request.nextUrl.searchParams.get('lang');
    const locale = requested === 'ar' || requested === 'en' ? requested : detectLocale(request);
    const url = request.nextUrl.clone();
    url.pathname = `/${locale}`;
    url.searchParams.delete('lang');
    const response = NextResponse.redirect(url, 307);
    response.cookies.set('lang', locale, { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' });
    return response;
  }

  return next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
