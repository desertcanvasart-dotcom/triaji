import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import localFont from 'next/font/local';
import './globals.css';
import SessionSync from '@/components/auth/SessionSync';

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
  variable: '--font-inter',
});

// Inter has no Arabic glyphs, so the Arabic clinic panel used to fall back to
// whatever the device had. Noto Sans Arabic (SIL OFL, shipped with the repo)
// matches the patient site.
const notoArabic = localFont({
  src: './fonts/NotoSansArabic-Arabic-Variable.woff2',
  weight: '100 900',
  style: 'normal',
  display: 'swap',
  variable: '--font-noto-arabic',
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
    <html lang="en" dir="ltr" className={`${inter.variable} ${notoArabic.variable}`}>
      <body className="bg-gray-50 text-gray-900 antialiased">
        <SessionSync />
        {children}
      </body>
    </html>
  );
}
