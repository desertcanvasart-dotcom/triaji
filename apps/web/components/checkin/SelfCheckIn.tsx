'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import type { Lang } from '@triaji/shared/i18n';
import { TicketCard, TicketPrintStyles, type TicketData } from './TicketCard';

/**
 * Self check-in screen for one doctor (signed link).
 *
 * Two ways in:
 *  - a reception tablet opened with ?kiosk=1 — on-screen keypad, the ticket is
 *    shown and printed here, and the screen resets for the next patient;
 *  - a patient's own phone after scanning the clinic's QR poster — after
 *    checking in they go to their live ticket page.
 */

interface Header {
  doctor: { name_ar: string | null; name_en: string | null; title_ar: string | null };
  clinic: { ar: string | null; en: string | null };
  now_serving: number | null;
}

interface Choice { booking_id: string; name: string; time: string }

const T = {
  welcome:   { ar: 'أهلاً بيك 👋', en: 'Welcome 👋' },
  title:     { ar: 'سجّل حضورك بنفسك', en: 'Check yourself in' },
  sub:       { ar: 'اكتب رقم الموبايل اللي حجزت بيه، وخد رقمك في الدور.', en: 'Enter the mobile number you booked with to get your queue number.' },
  phone:     { ar: 'رقم الموبايل', en: 'Mobile number' },
  submit:    { ar: 'سجّل حضوري', en: 'Check me in' },
  working:   { ar: 'لحظة...', en: 'One moment...' },
  choose:    { ar: 'مين اللي وصل؟', en: 'Who has arrived?' },
  chooseSub: { ar: 'لقينا أكتر من حجز النهارده بالرقم ده.', en: 'We found more than one booking today with this number.' },
  at:        { ar: 'الساعة', en: 'at' },
  print:     { ar: '🖨 اطبع التذكرة', en: '🖨 Print ticket' },
  next:      { ar: 'المريض اللي بعده', en: 'Next patient' },
  resetIn:   { ar: 'الشاشة هترجع للبداية بعد', en: 'This screen resets in' },
  seconds:   { ar: 'ثانية', en: 's' },
  back:      { ar: 'رجوع', en: 'Back' },
  again:     { ar: 'إنت متسجل بالفعل — ده رقمك', en: "You're already checked in — here's your number" },
  serving:   { ar: 'بيكشف دلوقتي رقم', en: 'Now serving' },
  noBooking: { ar: 'مش حاجز؟ كلّم الاستقبال وهيسجلوك.', en: 'No booking? Reception will register you.' },
  invalid:   { ar: 'الرابط ده مش شغال. اسأل الاستقبال.', en: 'This link does not work. Please ask at reception.' },
  failed:    { ar: 'حصل خطأ. حاول تاني أو اسأل الاستقبال.', en: 'Something went wrong. Try again or ask at reception.' },
  doctor:    { ar: 'د.', en: 'Dr.' },
  sent:      { ar: 'وبعتنالك الرقم على واتساب.', en: 'We also sent it to you on WhatsApp.' },
} as const;

const RESET_SECONDS = 45;
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', '✓'] as const;

export default function SelfCheckIn({ token, lang }: { token: string; lang: Lang }) {
  const t = (k: keyof typeof T) => T[k][lang];
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const router = useRouter();
  const kiosk = useSearchParams()?.get('kiosk') === '1';

  const [header, setHeader] = useState<Header | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [choices, setChoices] = useState<Choice[] | null>(null);
  const [ticket, setTicket] = useState<(TicketData & { already?: boolean; notification?: string }) | null>(null);
  const [countdown, setCountdown] = useState(RESET_SECONDS);
  const input = useRef<HTMLInputElement>(null);

  const loadHeader = useCallback(async () => {
    try {
      const res = await fetch(`/api/checkin/${encodeURIComponent(token)}`, { cache: 'no-store' });
      if (res.status === 404) return setInvalid(true);
      if (res.ok) setHeader((await res.json()) as Header);
    } catch {
      /* keep the last header */
    }
  }, [token]);

  useEffect(() => {
    loadHeader();
    const timer = setInterval(loadHeader, 30_000);
    return () => clearInterval(timer);
  }, [loadHeader]);

  const reset = useCallback(() => {
    setTicket(null);
    setChoices(null);
    setPhone('');
    setError('');
    setCountdown(RESET_SECONDS);
    input.current?.focus();
  }, []);

  // Kiosk: back to the start after a while so the next patient finds it ready.
  useEffect(() => {
    if (!kiosk || (!ticket && !choices && !error)) return;
    setCountdown(RESET_SECONDS);
    const timer = setInterval(() => {
      setCountdown((c) => {
        if (c <= 1) {
          reset();
          return RESET_SECONDS;
        }
        return c - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [kiosk, ticket, choices, error, reset]);

  async function submit(bookingId?: string) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/checkin/${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, booking_id: bookingId, locale: lang }),
      });
      const data = (await res.json()) as {
        error?: string;
        choose?: Choice[];
        success?: boolean;
      } & Partial<TicketData> & { already?: boolean; notification?: string };
      if (!res.ok) {
        setError(data.error ?? t('failed'));
        return;
      }
      if (data.choose) {
        setChoices(data.choose);
        return;
      }
      if (data.success && data.ticket) {
        setChoices(null);
        if (!kiosk) {
          router.push(`/${lang}/checkin/ticket/${encodeURIComponent(data.ticket)}${data.already ? '?again=1' : ''}`);
          return;
        }
        setTicket(data as TicketData & { already?: boolean; notification?: string });
      }
    } catch {
      setError(t('failed'));
    } finally {
      setBusy(false);
    }
  }

  function press(key: (typeof KEYS)[number]) {
    if (key === '⌫') setPhone((p) => p.slice(0, -1));
    else if (key === '✓') submit();
    else setPhone((p) => (p.length < 14 ? p + key : p));
  }

  const doctorName = header
    ? lang === 'en'
      ? header.doctor.name_en || header.doctor.name_ar
      : header.doctor.name_ar || header.doctor.name_en
    : null;
  const clinic = header ? (lang === 'en' ? header.clinic.en || header.clinic.ar : header.clinic.ar || header.clinic.en) : null;
  const otherLang = lang === 'ar' ? 'en' : 'ar';

  if (invalid) {
    return (
      <main dir={dir} className="min-h-screen bg-slate-100 flex items-center justify-center p-8 text-center">
        <p className="text-xl text-slate-700 max-w-md">{t('invalid')}</p>
      </main>
    );
  }

  return (
    <main dir={dir} className="min-h-screen bg-slate-100 text-slate-900">
      <TicketPrintStyles />
      {/* Hero */}
      <header className="relative overflow-hidden bg-gradient-to-br from-teal-700 via-teal-600 to-emerald-500 text-white">
        <div className="absolute -top-24 -end-24 h-72 w-72 rounded-full bg-white/10 blur-2xl" aria-hidden />
        <div className="absolute -bottom-32 -start-16 h-72 w-72 rounded-full bg-emerald-300/20 blur-3xl" aria-hidden />
        <div className="relative mx-auto flex max-w-3xl items-start justify-between gap-4 px-6 pt-6 pb-24">
          <div className="min-w-0">
            {clinic && <p className="text-sm text-teal-50/90 truncate">{clinic}</p>}
            {doctorName && (
              <p className="text-2xl sm:text-3xl font-extrabold truncate">
                {t('doctor')} {doctorName}
              </p>
            )}
            {header?.now_serving != null && (
              <p className="mt-2 inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-sm backdrop-blur">
                <span className="h-2 w-2 rounded-full bg-amber-300 animate-pulse" aria-hidden />
                {t('serving')}{' '}
                <span className="font-bold tabular-nums">{header.now_serving.toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-GB')}</span>
              </p>
            )}
          </div>
          <a
            href={`/${otherLang}/checkin/${encodeURIComponent(token)}${kiosk ? '?kiosk=1' : ''}`}
            className="no-print shrink-0 rounded-full bg-white/15 px-4 py-2 text-sm font-semibold hover:bg-white/25"
          >
            {otherLang === 'en' ? 'English' : 'عربي'}
          </a>
        </div>
      </header>

      <div className="relative mx-auto -mt-16 max-w-3xl px-4 pb-12">
        {ticket ? (
          <div className="mx-auto max-w-sm">
            {ticket.already && <p className="mb-3 text-center font-semibold text-teal-800">{t('again')}</p>}
            <TicketCard data={ticket} lang={lang} />
            {ticket.notification === 'sent' && <p className="mt-3 text-center text-sm text-slate-600">{t('sent')}</p>}
            <div className="no-print mt-5 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => window.print()}
                className="rounded-2xl bg-slate-900 px-4 py-4 text-lg font-bold text-white shadow-lg shadow-slate-900/20 active:scale-[0.98]"
              >
                {t('print')}
              </button>
              <button
                type="button"
                onClick={reset}
                className="rounded-2xl bg-white px-4 py-4 text-lg font-bold text-teal-800 ring-2 ring-teal-600 active:scale-[0.98]"
              >
                {t('next')}
              </button>
            </div>
            <p className="no-print mt-3 text-center text-xs text-slate-500">
              {t('resetIn')} {countdown} {t('seconds')}
            </p>
          </div>
        ) : choices ? (
          <section className="mx-auto max-w-md rounded-[2rem] bg-white p-6 shadow-xl shadow-teal-900/10">
            <h1 className="text-2xl font-extrabold">{t('choose')}</h1>
            <p className="mt-1 text-slate-600">{t('chooseSub')}</p>
            <div className="mt-5 grid gap-3">
              {choices.map((c) => (
                <button
                  key={c.booking_id}
                  type="button"
                  disabled={busy}
                  onClick={() => submit(c.booking_id)}
                  className="flex items-center justify-between rounded-2xl border-2 border-teal-100 bg-teal-50/60 px-5 py-4 text-start hover:border-teal-500 disabled:opacity-60"
                >
                  <span className="text-lg font-bold">{c.name}</span>
                  <span className="text-sm text-slate-600 tabular-nums">
                    {t('at')} {c.time}
                  </span>
                </button>
              ))}
            </div>
            <button type="button" onClick={reset} className="mt-4 text-sm font-semibold text-slate-500 hover:text-slate-800">
              {t('back')}
            </button>
          </section>
        ) : (
          <section className="mx-auto max-w-md rounded-[2rem] bg-white p-6 sm:p-8 shadow-xl shadow-teal-900/10">
            <p className="text-sm font-semibold text-teal-700">{t('welcome')}</p>
            <h1 className="mt-1 text-3xl font-extrabold">{t('title')}</h1>
            <p className="mt-2 text-slate-600">{t('sub')}</p>

            <form
              className="mt-6"
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
            >
              <label htmlFor="checkin-phone" className="block text-sm font-medium text-slate-700">
                {t('phone')}
              </label>
              <input
                id="checkin-phone"
                ref={input}
                dir="ltr"
                inputMode="numeric"
                autoComplete="tel"
                autoFocus
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="01xxxxxxxxx"
                className="mt-2 w-full rounded-2xl border-2 border-slate-200 bg-slate-50 px-4 py-4 text-center text-3xl font-bold tracking-widest tabular-nums focus:border-teal-500 focus:bg-white focus:outline-none"
              />

              {error && (
                <p role="alert" className="mt-3 rounded-2xl bg-rose-50 px-4 py-3 text-rose-800">
                  {error}
                </p>
              )}

              {kiosk ? (
                <div className="mt-5 grid grid-cols-3 gap-3" dir="ltr">
                  {KEYS.map((k) => (
                    <button
                      key={k}
                      type="button"
                      disabled={busy || (k === '✓' && phone.length < 10)}
                      onClick={() => press(k)}
                      className={`rounded-2xl py-5 text-3xl font-bold active:scale-95 transition disabled:opacity-40 ${
                        k === '✓'
                          ? 'bg-gradient-to-br from-teal-600 to-emerald-500 text-white shadow-lg shadow-teal-700/30'
                          : k === '⌫'
                            ? 'bg-slate-200 text-slate-700'
                            : 'bg-slate-100 text-slate-900 hover:bg-slate-200'
                      }`}
                      aria-label={k === '✓' ? t('submit') : k === '⌫' ? 'delete' : k}
                    >
                      {k}
                    </button>
                  ))}
                </div>
              ) : (
                <button
                  type="submit"
                  disabled={busy || phone.trim().length < 10}
                  className="mt-5 w-full rounded-2xl bg-gradient-to-br from-teal-600 to-emerald-500 px-4 py-4 text-xl font-bold text-white shadow-lg shadow-teal-700/30 active:scale-[0.98] disabled:opacity-50"
                >
                  {busy ? t('working') : t('submit')}
                </button>
              )}
              {kiosk && busy && <p className="mt-3 text-center text-slate-500">{t('working')}</p>}
              {kiosk && error && (
                <p className="mt-2 text-center text-xs text-slate-500">
                  {t('resetIn')} {countdown} {t('seconds')}
                </p>
              )}
            </form>
            <p className="mt-6 text-center text-sm text-slate-500">{t('noBooking')}</p>
          </section>
        )}
      </div>
    </main>
  );
}
