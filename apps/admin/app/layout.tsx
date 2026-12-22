import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import './globals.css';
import SessionSync from '@/components/auth/SessionSync';

// The same font as the doctor portal: Noto Sans Arabic, shipped with the repo
// (variable weight 100–900, SIL OFL) instead of fetched from Google Fonts,
// which failed the build whenever the download did. Split by script as Google
// serves it: the Arabic file first, the Latin letters and digits after it.
const notoArabic = localFont({
  src: './fonts/NotoSansArabic-Arabic-Variable.woff2',
  weight: '100 900',
  style: 'normal',
  display: 'swap',
  variable: '--font-noto-arabic',
  // Without this Next adds an Arial fallback right after the Arabic file, and
  // every Latin letter and digit came out in Arial instead of Noto.
  adjustFontFallback: false,
});
const notoLatin = localFont({
  src: './fonts/NotoSansArabic-Latin-Variable.woff2',
  weight: '100 900',
  style: 'normal',
  display: 'swap',
  variable: '--font-noto-latin',
});

export const metadata: Metadata = {
  robots: { index: false, follow: false },
  title: 'DoctorTrio Admin',
  description: 'DoctorTrio Admin Panel — Hospital & Clinic Management',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0D7A7A',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" dir="ltr" className={`${notoArabic.variable} ${notoLatin.variable}`}>
      <body className="bg-canvas text-gray-900 antialiased">
        <SessionSync />
        {children}
      </body>
    </html>
  );
}
