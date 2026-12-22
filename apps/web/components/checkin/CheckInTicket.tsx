'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import type { Lang } from '@triaji/shared/i18n';
import { TicketCard, TicketPrintStyles, type TicketData } from './TicketCard';

/**
 * A patient's live queue ticket on their own phone. Refreshes on its own and
 * buzzes when the number is called, so they can wait anywhere nearby.
 */

const POLL_MS = 15_000;

const T = {
  title:   { ar: 'تذكرتك', en: 'Your ticket' },
  again:   { ar: 'إنت متسجل بالفعل — ده رقمك', en: "You're already checked in — here's your number" },
  live:    { ar: 'الصفحة دي بتتحدّث لوحدها. سيبها مفتوحة وهنبهك لما دورك ييجي.', en: 'This page updates by itself. Keep it open and we will alert you when it is your turn.' },
  print:   { ar: '🖨 اطبع / احفظ', en: '🖨 Print / save' },
  invalid: { ar: 'التذكرة دي مش موجودة. اسأل الاستقبال.', en: 'This ticket could not be found. Please ask at reception.' },
  offline: { ar: 'مفيش اتصال — بنحاول تاني...', en: 'Offline — retrying...' },
} as const;

export default function CheckInTicket({ ticket, lang }: { ticket: string; lang: Lang }) {
  const t = (k: keyof typeof T) => T[k][lang];
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const again = useSearchParams()?.get('again') === '1';
  const [data, setData] = useState<TicketData | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [offline, setOffline] = useState(false);
  const lastState = useRef<TicketData['state'] | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/checkin/ticket/${encodeURIComponent(ticket)}`, { cache: 'no-store' });
      if (res.status === 404) return setInvalid(true);
      if (!res.ok) throw new Error();
      const next = (await res.json()) as TicketData;
      if (lastState.current && lastState.current !== 'called' && next.state === 'called') {
        navigator.vibrate?.([300, 150, 300, 150, 600]);
      }
      lastState.current = next.state;
      setData(next);
      setOffline(false);
    } catch {
      setOffline(true);
    }
  }, [ticket]);

  useEffect(() => {
    load();
    const timer = setInterval(load, POLL_MS);
    const onVisible = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);

  return (
    <main dir={dir} className="min-h-screen bg-slate-100 text-slate-900">
      <TicketPrintStyles />
      <div className="h-40 bg-gradient-to-br from-teal-700 via-teal-600 to-emerald-500" aria-hidden />
      <div className="relative mx-auto -mt-32 max-w-sm px-4 pb-12">
        <h1 className="no-print mb-4 text-center text-xl font-bold text-white">{t('title')}</h1>
        {invalid ? (
          <p className="rounded-3xl bg-white p-6 text-center text-slate-700 shadow-xl">{t('invalid')}</p>
        ) : !data ? (
          <div className="h-96 animate-pulse rounded-[2rem] bg-white/80 shadow-xl" />
        ) : (
          <>
            {again && <p className="no-print mb-3 rounded-2xl bg-white/90 px-4 py-2 text-center font-semibold text-teal-800">{t('again')}</p>}
            <TicketCard data={data} lang={lang} />
            {data.state === 'waiting' && <p className="no-print mt-4 text-center text-sm text-slate-600">{t('live')}</p>}
            {offline && <p className="no-print mt-2 text-center text-sm text-amber-700">{t('offline')}</p>}
            <button
              type="button"
              onClick={() => window.print()}
              className="no-print mt-5 w-full rounded-2xl bg-white px-4 py-3 font-bold text-teal-800 ring-2 ring-teal-600"
            >
              {t('print')}
            </button>
          </>
        )}
      </div>
    </main>
  );
}
