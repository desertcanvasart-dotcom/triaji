'use client';

import { usePathname } from 'next/navigation';
import LanguageToggle from './LanguageToggle';

/**
 * A language switch for every page that doesn't already carry one.
 *
 * Mounted once in each locale layout. Marketing pages, the chat and the doctor
 * portal render their own switch in their header or sidebar; everything else
 * (patient account pages, booking, lab / pharmacy / clinic pages, doctor
 * sign-in and registration…) had no way to change language at all, so they
 * get this pill in the bottom corner.
 */

/** First path segment(s) after the locale whose pages have their own switch. */
const HAS_OWN_SWITCH = [
  '', // home
  'about',
  'contact',
  'privacy',
  'terms',
  'providers',
  'patients',
  'chat',
  'health-assistant',
  'docs',
  // Signed-in doctor portal — the switch is in the sidebar.
  'doctor/today',
  'doctor/dashboard',
  'doctor/calendar',
  'doctor/availability',
  'doctor/patients',
  'doctor/quick-intake',
  'doctor/exam-fields',
  'doctor/visit-types',
  'doctor/reports',
  'doctor/expenses',
  'doctor/insurance',
  'doctor/messages',
  'doctor/assistants',
  'doctor/settings',
  'doctor/consultation',
];

/** Full-screen surfaces where a floating control would be in the way. */
const NO_SWITCH = [
  'display', // waiting-room TV screen
  'checkin', // self check-in kiosk and ticket (own language link)
  'telehealth', // video call
  'doctor/invoice', // printable receipt
];

function matches(rest: string, prefixes: string[]): boolean {
  return prefixes.some((p) => (p === '' ? rest === '' : rest === p || rest.startsWith(`${p}/`)));
}

export default function FloatingLanguageSwitch({ lang }: { lang: 'ar' | 'en' }) {
  const pathname = usePathname() ?? '';
  const rest = pathname.replace(/^\/(ar|en)\/?/, '').replace(/\/$/, '');

  if (matches(rest, HAS_OWN_SWITCH) || matches(rest, NO_SWITCH)) return null;

  return (
    // `end-4` follows the reading direction; print:hidden keeps it off
    // prescriptions and other printed documents.
    <div className="fixed bottom-4 end-4 z-40 print:hidden">
      <LanguageToggle lang={lang} variant="floating" />
    </div>
  );
}
