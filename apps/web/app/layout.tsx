import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import MarketingAnalytics from '@/components/MarketingAnalytics';
import { measurementId } from '@/lib/marketing-analytics';
import { SITE_ORIGIN } from '@/lib/seo';
import localFont from 'next/font/local';
import './globals.css';

// Noto Sans Arabic ships with the repo (variable weight 100–900, SIL OFL)
// instead of coming from next/font/google: that fetches the font from Google
// on every build, and a failed download fails the whole build.
//
// The family is split by script, as Google serves it: one file holds the
// Arabic glyphs, the other the Latin letters and digits. The Arabic file comes
// first in the stack; anything it lacks falls through to the Latin one.
const notoArabic = localFont({
  src: './fonts/NotoSansArabic-Arabic-Variable.woff2',
  weight: '100 900',
  style: 'normal',
  display: 'swap',
  variable: '--font-noto-arabic',
  fallback: ['Tahoma', 'Arial', 'sans-serif'],
});
const notoLatin = localFont({
  src: './fonts/NotoSansArabic-Latin-Variable.woff2',
  weight: '100 900',
  style: 'normal',
  display: 'swap',
  variable: '--font-noto-latin',
  fallback: ['Arial', 'sans-serif'],
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_ORIGIN),
  robots: { index: false, follow: false },
  title: 'دكتور تريو — الدكتور الصح، في المكان الصح',
  description: 'منصة فرز طبي ذكية بالعربي — الدكتور الصح، في المكان الصح',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0D7A7A',
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const locale = (await headers()).get('x-site-locale') === 'en' ? 'en' : 'ar';
  return (
    <html lang={locale} dir={locale === 'ar' ? 'rtl' : 'ltr'} className={`${notoArabic.variable} ${notoLatin.variable}`}>
      <body className="font-cairo bg-canvas text-gray-900 antialiased">
        {children}
        <MarketingAnalytics configured={measurementId() !== null} />
      </body>
    </html>
  );
}
