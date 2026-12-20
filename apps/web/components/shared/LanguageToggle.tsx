'use client';

import { useCallback } from 'react';
import { usePathname, useRouter } from 'next/navigation';

interface LanguageToggleProps {
  lang: 'ar' | 'en';
  /**
   * inline   — a text button for page headers (default)
   * sidebar  — a full-width row for portal sidebars
   * floating — a pill pinned to the bottom corner, for pages with no header
   */
  variant?: 'inline' | 'sidebar' | 'floating';
}

const STYLES: Record<NonNullable<LanguageToggleProps['variant']>, string> = {
  inline:
    'text-sm font-medium text-[#0D7A7A] hover:text-[#0A6363] transition-colors px-2 py-1 rounded-md hover:bg-teal-50',
  sidebar:
    'w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-[#1A2F4A] border border-gray-200 hover:bg-gray-50 rounded-lg transition-colors',
  floating:
    'flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-[#0D7A7A] bg-white border border-gray-200 rounded-full shadow-md hover:bg-teal-50 transition-colors',
};

export default function LanguageToggle({ lang, variant = 'inline' }: LanguageToggleProps) {
  const pathname = usePathname();
  const router = useRouter();

  const toggleLanguage = useCallback(() => {
    const newLang = lang === 'ar' ? 'en' : 'ar';

    // Set the lang cookie (expires in 1 year)
    document.cookie = `lang=${newLang}; path=/; max-age=${60 * 60 * 24 * 365}; SameSite=Lax`;

    // Replace the locale prefix in the current path, keeping the query string
    // (booking, payment and results pages carry their state there).
    const newPath = pathname.replace(/^\/(ar|en)(\/|$)/, `/${newLang}$2`);

    router.push(`${newPath}${window.location.search}${window.location.hash}`);
  }, [lang, pathname, router]);

  return (
    <button
      type="button"
      onClick={toggleLanguage}
      // The label is in the *other* language, so mark it for screen readers.
      lang={lang === 'ar' ? 'en' : 'ar'}
      aria-label={lang === 'ar' ? 'Switch to English' : 'التحويل إلى العربية'}
      className={STYLES[variant]}
    >
      {variant !== 'inline' && <span aria-hidden="true">🌐</span>}
      {lang === 'ar' ? 'English' : 'العربية'}
    </button>
  );
}
