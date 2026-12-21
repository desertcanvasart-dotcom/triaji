import type { Metadata } from 'next';
import Link from 'next/link';
import SiteNavbar from '@/components/shared/SiteNavbar';
import SiteFooter from '@/components/shared/SiteFooter';
import { ROLES } from '@/content/docs';

export const metadata: Metadata = {
  title: 'Help Centre | DoctorTrio',
  description: 'DoctorTrio step-by-step guides. The help centre is currently available in Arabic.',
  robots: { index: false, follow: true },
};

const ROLE_EN: Record<string, string> = {
  patient: 'Patients',
  doctor: 'Doctors',
  assistant: "Doctor's assistants",
  'clinic-owner': 'Clinic owners',
  receptionist: 'Clinic reception',
  'clinic-billing': 'Clinic billing',
  lab: 'Labs & radiology centres',
  pharmacy: 'Pharmacies',
  icu: 'ICU coordinators',
};

export default function EnglishDocsPage() {
  return (
    <div dir="ltr" className="min-h-screen bg-canvas bg-[radial-gradient(ellipse_at_top,rgb(23_153_143/0.16),transparent_55%)]">
      <SiteNavbar lang="en" />
      <main className="mx-auto max-w-3xl px-4 py-16">
        <p className="mb-3 inline-block rounded-full bg-teal-50 px-4 py-1 text-sm font-semibold text-teal-700">Help Centre</p>
        <h1 className="text-3xl font-bold text-gray-900 md:text-4xl">Step-by-step guides for every DoctorTrio role</h1>
        <p className="mt-4 leading-7 text-gray-600">
          The help centre is currently available in Arabic. Pick a guide below to open it, or{' '}
          <Link href="/en/contact" className="font-semibold text-teal-700 underline underline-offset-4">contact us</Link>{' '}
          if you need help in English.
        </p>
        <ul className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {ROLES.map((r) => (
            <li key={r.slug}>
              <Link href={`/ar/docs/${r.slug}`} hrefLang="ar" className="flex items-center gap-3 rounded-2xl border border-gray-200 bg-white p-4 transition-colors hover:border-teal-300">
                <span className="text-2xl" aria-hidden="true">{r.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-bold text-gray-900">{ROLE_EN[r.slug] ?? r.slug}</span>
                  <span className="block text-sm text-gray-500" lang="ar" dir="rtl">دليل {r.name}</span>
                </span>
                <span className="text-teal-600" aria-hidden="true">→</span>
              </Link>
            </li>
          ))}
        </ul>
        <Link href="/ar/docs" hrefLang="ar" className="mt-8 inline-block rounded-xl bg-teal-600 px-5 py-3 font-bold text-white transition-colors hover:bg-teal-700">
          Open the Arabic help centre
        </Link>
      </main>
      <SiteFooter lang="en" />
    </div>
  );
}
