'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import type { Lang } from '@triaji/shared/i18n';
import { placeQuery, useWorkPlace } from '@/lib/doctor/work-place-client';

/**
 * Self check-in setup, opened from the Today screen: the doctor's signed
 * check-in link as a QR code for a reception poster, plus the kiosk mode for a
 * tablet at the desk.
 */

const T = {
  title:      { ar: 'الحضور الذاتي', en: 'Self check-in' },
  intro: {
    ar: 'المرضى اللي حاجزين يسجّلوا حضورهم بنفسهم برقم الموبايل، وياخدوا رقمهم في الدور على طول — من غير طابور عند الاستقبال.',
    en: 'Booked patients check themselves in with their mobile number and get their queue number right away — no line at the desk.',
  },
  wayQr:      { ar: '١. علّق البوستر ده في الاستقبال', en: '1. Put this poster up at reception' },
  wayQrSub:   { ar: 'المريض يصوّر الكود بموبايله ويتابع دوره منه.', en: 'Patients scan it with their phone and follow their turn there.' },
  wayKiosk:   { ar: '٢. أو شغّل تابلت عند الاستقبال', en: '2. Or run a tablet at reception' },
  wayKioskSub:{ ar: 'شاشة بأرقام كبيرة، وبتطبع التذكرة لو فيه طابعة.', en: 'Big keypad, and it prints the ticket if a printer is attached.' },
  printPoster:{ ar: '🖨 اطبع البوستر', en: '🖨 Print poster' },
  openKiosk:  { ar: '🖥 افتح وضع التابلت', en: '🖥 Open tablet mode' },
  copy:       { ar: 'انسخ الرابط', en: 'Copy link' },
  copied:     { ar: 'اتنسخ ✓', en: 'Copied ✓' },
  close:      { ar: 'إغلاق', en: 'Close' },
  rules: {
    ar: 'التسجيل بيفتح قبل المعاد بساعتين، وللحجوزات في العيادة بس. اللي مش حاجز بيتسجل من الاستقبال.',
    en: 'Check-in opens 2 hours before the appointment, for clinic visits only. Patients without a booking register at the desk.',
  },
  posterTitle:{ ar: 'سجّل حضورك بنفسك', en: 'Check yourself in' },
  posterSub:  { ar: 'صوّر الكود بكاميرا الموبايل، واكتب رقمك اللي حجزت بيه، وخد رقمك في الدور.', en: 'Scan with your phone camera, enter the number you booked with, and get your queue number.' },
  doctor:     { ar: 'د.', en: 'Dr.' },
  failed:     { ar: 'تعذّر تجهيز الرابط. حاول تاني.', en: 'Could not prepare the link. Please try again.' },
} as const;

export default function SelfCheckInDialog({
  lang,
  doctorName,
  onClose,
}: {
  lang: Lang;
  doctorName: string | null;
  onClose: () => void;
}) {
  const t = (k: keyof typeof T) => T[k][lang];
  // With several clinics the link and poster are for the one the desk is at.
  const workPlace = useWorkPlace();
  const [place, setPlace] = useState<{ name_ar: string; name_en: string | null } | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/doctor/checkin-link?locale=${lang}${placeQuery(workPlace)}`);
        const data = (await res.json()) as { path?: string; place?: { name_ar: string; name_en: string | null } | null };
        if (!res.ok || !data.path) throw new Error();
        const full = `${window.location.origin}${data.path}`;
        const image = await QRCode.toDataURL(full, { width: 480, margin: 1, color: { dark: '#0f3d3a', light: '#ffffff' } });
        if (!cancelled) {
          setUrl(full);
          setQr(image);
          setPlace(data.place ?? null);
        }
      } catch {
        if (!cancelled) setError(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [lang, workPlace]);

  const placeName = place ? (lang === 'en' ? place.name_en || place.name_ar : place.name_ar) : null;

  async function copy() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked — the link is visible to copy by hand */
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-teal-950/50 p-4" role="dialog" aria-modal="true">
      <style>{`
        @media print {
          @page { size: A4 portrait; margin: 15mm; }
          body * { visibility: hidden !important; }
          .checkin-poster, .checkin-poster * { visibility: visible !important; }
          .checkin-poster { display: flex !important; position: absolute !important; inset: 0 !important; }
        }
      `}</style>

      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white shadow-2xl">
        <div className="bg-gradient-to-br from-teal-700 via-teal-600 to-emerald-500 px-6 py-5 text-white">
          <h2 className="text-xl font-bold">🎫 {t('title')}</h2>
          <p className="mt-1 text-sm text-teal-50">{t('intro')}</p>
          {placeName && (
            <p className="mt-2 inline-block rounded-full bg-white/20 px-3 py-0.5 text-sm font-semibold">📍 {placeName}</p>
          )}
        </div>

        <div className="p-6">
          {error ? (
            <p className="rounded-xl bg-rose-50 p-3 text-rose-800">{t('failed')}</p>
          ) : (
            <div className="grid gap-6 sm:grid-cols-2">
              <section className="rounded-2xl border border-slate-200 p-4 text-center">
                <h3 className="font-bold text-slate-900">{t('wayQr')}</h3>
                <p className="mt-1 text-sm text-slate-600">{t('wayQrSub')}</p>
                <div className="mx-auto mt-4 aspect-square w-44 rounded-2xl bg-slate-50 p-2 ring-1 ring-slate-200">
                  {qr ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={qr} alt="QR" className="h-full w-full" />
                  ) : (
                    <div className="h-full w-full animate-pulse rounded-xl bg-slate-200" />
                  )}
                </div>
                <button
                  type="button"
                  disabled={!qr}
                  onClick={() => window.print()}
                  className="mt-4 w-full rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {t('printPoster')}
                </button>
              </section>

              <section className="flex flex-col rounded-2xl border border-slate-200 p-4 text-center">
                <h3 className="font-bold text-slate-900">{t('wayKiosk')}</h3>
                <p className="mt-1 text-sm text-slate-600">{t('wayKioskSub')}</p>
                <div className="my-4 flex flex-1 items-center justify-center text-6xl" aria-hidden>
                  📲
                </div>
                <a
                  href={url ? `${url}?kiosk=1` : undefined}
                  target="_blank"
                  rel="noopener"
                  aria-disabled={!url}
                  className="w-full rounded-xl bg-gradient-to-br from-teal-600 to-emerald-500 px-4 py-2.5 text-sm font-semibold text-white aria-disabled:opacity-50"
                >
                  {t('openKiosk')}
                </a>
                <button
                  type="button"
                  disabled={!url}
                  onClick={copy}
                  className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  {copied ? t('copied') : t('copy')}
                </button>
              </section>
            </div>
          )}

          <p className="mt-5 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">{t('rules')}</p>

          <div className="mt-5 flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 px-5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              {t('close')}
            </button>
          </div>
        </div>
      </div>

      {/* The printed poster (only visible when printing). */}
      {qr && (
        <div className="checkin-poster hidden flex-col items-center justify-center bg-white text-center" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
          <p className="text-[42pt] font-extrabold text-teal-800">{t('posterTitle')}</p>
          {doctorName && (
            <p className="mt-2 text-[20pt] font-bold text-slate-800">
              {t('doctor')} {doctorName}
            </p>
          )}
          {placeName && <p className="mt-1 text-[16pt] text-slate-700">{placeName}</p>}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt="" className="my-8 w-[110mm]" />
          <p className="max-w-[150mm] text-[18pt] text-slate-700">{t('posterSub')}</p>
          <p className="mt-6 text-[12pt] text-slate-500">DoctorTrio · دكتور تريو</p>
        </div>
      )}
    </div>
  );
}
