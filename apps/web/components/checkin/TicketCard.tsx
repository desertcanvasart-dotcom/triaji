'use client';

import type { Lang } from '@triaji/shared/i18n';

/**
 * The queue ticket a patient gets after self check-in. Shown on the kiosk, on
 * the patient's own phone (live), and printed on an 80 mm receipt printer.
 */

export interface TicketData {
  ticket: string;
  number: number;
  name: string;
  state: 'waiting' | 'called' | 'done' | 'expired';
  ahead: number;
  wait_minutes: number;
  now_serving: number | null;
  checked_in_at: string;
  date: string;
  doctor: { name_ar: string | null; name_en: string | null; title_ar: string | null };
  clinic: { ar: string | null; en: string | null };
}

export const TICKET_T = {
  yourNumber: { ar: 'رقمك في الدور', en: 'Your number' },
  ahead:      { ar: 'قبلك', en: 'Ahead of you' },
  patients:   { ar: 'مريض', en: 'patients' },
  wait:       { ar: 'الانتظار المتوقع', en: 'Estimated wait' },
  minutes:    { ar: 'دقيقة تقريباً', en: 'min approx.' },
  serving:    { ar: 'بيكشف دلوقتي', en: 'Now serving' },
  yourTurn:   { ar: 'دورك دلوقتي! اتفضل ادخل', en: "It's your turn — please go in" },
  nextUp:     { ar: 'إنت اللي عليك الدور الجاي', en: "You're next" },
  done:       { ar: 'الزيارة دي خلصت. ألف سلامة!', en: 'This visit is finished. Get well soon!' },
  expired:    { ar: 'التذكرة دي كانت ليوم تاني', en: 'This ticket was for another day' },
  checkedIn:  { ar: 'سجّلت حضورك', en: 'Checked in' },
  doctor:     { ar: 'د.', en: 'Dr.' },
  keep:       { ar: 'خلّي التذكرة دي معاك لحد ما ننادي رقمك', en: 'Keep this ticket until your number is called' },
} as const;

const NUM_LOCALE: Record<Lang, string> = { ar: 'ar-EG', en: 'en-GB' };

export function TicketCard({ data, lang }: { data: TicketData; lang: Lang }) {
  const t = (k: keyof typeof TICKET_T) => TICKET_T[k][lang];
  const n = (v: number) => v.toLocaleString(NUM_LOCALE[lang]);
  const doctorName = lang === 'en' ? data.doctor.name_en || data.doctor.name_ar : data.doctor.name_ar || data.doctor.name_en;
  const clinic = lang === 'en' ? data.clinic.en || data.clinic.ar : data.clinic.ar || data.clinic.en;
  const time = new Date(data.checked_in_at).toLocaleTimeString(NUM_LOCALE[lang], {
    timeZone: 'Africa/Cairo',
    hour: 'numeric',
    minute: '2-digit',
  });
  const called = data.state === 'called';

  return (
    <article
      className={`checkin-ticket relative overflow-hidden rounded-[2rem] bg-white text-slate-900 shadow-xl shadow-teal-900/10 ring-1 ring-slate-200 ${
        called ? 'ring-4 ring-amber-400' : ''
      }`}
    >
      {/* Header band */}
      <div className="ticket-band bg-gradient-to-br from-teal-600 via-teal-600 to-emerald-500 px-6 pt-6 pb-10 text-white text-center">
        <p className="text-sm/5 opacity-90">{clinic}</p>
        <p className="text-lg font-bold">
          {t('doctor')} {doctorName}
        </p>
        {data.doctor.title_ar && lang === 'ar' && <p className="text-sm opacity-90">{data.doctor.title_ar}</p>}
      </div>

      {/* Perforation */}
      <div className="ticket-perf relative -mt-5 mb-5 flex items-center" aria-hidden>
        <span className="absolute -start-5 h-10 w-10 rounded-full bg-slate-100" />
        <span className="mx-8 flex-1 border-t-2 border-dashed border-slate-200" />
        <span className="absolute -end-5 h-10 w-10 rounded-full bg-slate-100" />
      </div>

      <div className="px-6 pb-6 pt-2 text-center">
        <p className="text-sm font-medium text-slate-500">{t('yourNumber')}</p>
        <p className="ticket-number font-black leading-none tabular-nums text-teal-700 text-[6.5rem] my-1">{n(data.number)}</p>
        {data.name && <p className="text-xl font-bold">{data.name}</p>}

        {called && (
          <p className="mt-4 rounded-2xl bg-amber-100 px-4 py-3 text-lg font-bold text-amber-900 animate-pulse">{t('yourTurn')}</p>
        )}
        {data.state === 'done' && <p className="mt-4 rounded-2xl bg-slate-100 px-4 py-3 font-semibold text-slate-700">{t('done')}</p>}
        {data.state === 'expired' && <p className="mt-4 rounded-2xl bg-slate-100 px-4 py-3 font-semibold text-slate-700">{t('expired')}</p>}

        {data.state === 'waiting' && (
          <div className="mt-5 grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-teal-50 px-3 py-3">
              <p className="text-xs font-medium text-teal-700">{t('ahead')}</p>
              <p className="text-2xl font-extrabold text-teal-900 tabular-nums">
                {n(data.ahead)} <span className="text-sm font-semibold">{t('patients')}</span>
              </p>
            </div>
            <div className="rounded-2xl bg-amber-50 px-3 py-3">
              <p className="text-xs font-medium text-amber-700">{t('wait')}</p>
              <p className="text-2xl font-extrabold text-amber-900 tabular-nums">
                {n(data.wait_minutes)} <span className="text-sm font-semibold">{t('minutes')}</span>
              </p>
            </div>
          </div>
        )}
        {data.state === 'waiting' && data.ahead === 0 && (
          <p className="mt-3 font-semibold text-emerald-700">{t('nextUp')}</p>
        )}
        {data.now_serving != null && data.state === 'waiting' && (
          <p className="mt-3 text-sm text-slate-500">
            {t('serving')}: <span className="font-bold text-slate-800 tabular-nums">{n(data.now_serving)}</span>
          </p>
        )}

        <p className="mt-5 text-xs text-slate-400">
          {t('checkedIn')} · {time}
        </p>
        <p className="print-only hidden mt-2 text-xs text-slate-500">{t('keep')}</p>
      </div>
    </article>
  );
}

/** Print only the ticket, sized for an 80 mm receipt printer (also fine on A4). */
export function TicketPrintStyles() {
  return (
    <style>{`
      @media print {
        @page { size: 80mm auto; margin: 4mm; }
        body * { visibility: hidden !important; }
        .checkin-ticket, .checkin-ticket * { visibility: visible !important; }
        /* Measure from the paper, not from the page column the ticket sits in. */
        main :has(.checkin-ticket) { position: static !important; }
        .checkin-ticket { position: absolute !important; inset: 0 auto auto 0 !important; width: 72mm !important;
          box-shadow: none !important; border-radius: 0 !important; }
        .checkin-ticket .ticket-band { background: #fff !important; color: #000 !important; border-bottom: 1px solid #000; padding-bottom: 8px !important; }
        .checkin-ticket .ticket-perf { display: none !important; }
        .checkin-ticket .ticket-number { color: #000 !important; font-size: 64pt !important; }
        .checkin-ticket .print-only { display: block !important; }
        .checkin-ticket .animate-pulse { animation: none !important; }
      }
    `}</style>
  );
}
