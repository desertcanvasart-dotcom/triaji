'use client';

import { placeQuery, storedWorkPlace, useWorkPlace } from '@/lib/doctor/work-place-client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type { Lang } from '@triaji/shared/i18n';
import { useDoctorView } from './DoctorViewContext';
import OpenExamButton from './OpenExamButton';

/**
 * "Now seeing": who is in the room, who is next, and the buttons that move the
 * queue on (open the visit, done, call next).
 *
 *  - NowSeeingCard  — the card itself; the Today screen feeds it its own data.
 *  - NowSeeingPanel — loads today's queue by itself, for the doctor's home page.
 */

export interface NowSeeingPatient {
  key: string;
  queue_id: string | null;
  booking_id: string | null;
  queue_number: number | null;
  patient_name: string | null;
  chief_complaint?: string | null;
}

const T = {
  inRoom:     { ar: 'داخل الكشف الآن', en: 'In the room now' },
  noneInRoom: { ar: 'مفيش مريض داخل الكشف دلوقتي', en: 'No patient in the room right now' },
  openExam:   { ar: 'فتح الكشف', en: 'Open exam' },
  prescribe:  { ar: 'اكتب روشتة', en: 'Write prescription' },
  markDone:   { ar: 'تم الكشف', en: 'Mark done' },
  callNext:   { ar: 'نداء المريض التالي', en: 'Call next patient' },
  next:       { ar: 'التالي', en: 'Next' },
  noNext:     { ar: 'مفيش حد مستني', en: 'Nobody waiting' },
  waiting:    { ar: 'في الانتظار', en: 'waiting' },
  unknown:    { ar: 'مريض', en: 'Patient' },
  today:      { ar: 'يوم العمل', en: 'Today' },
  failed:     { ar: 'حصل خطأ، حاول تاني', en: 'Something went wrong, please try again' },
} as const;

export function NowSeeingCard({
  lang,
  current,
  next,
  waitingCount,
  canExam,
  busy,
  onDone,
  onCallNext,
  footer,
}: {
  lang: Lang;
  current: NowSeeingPatient | null;
  next: NowSeeingPatient | null;
  waitingCount: number;
  /** Assistants run the front desk; opening the exam is the doctor's. */
  canExam: boolean;
  busy: boolean;
  onDone: (patient: NowSeeingPatient) => void;
  onCallNext: () => void;
  footer?: React.ReactNode;
}) {
  const t = (k: keyof typeof T) => T[k][lang];
  // Latin digits, like the queue numbers beside them.
  const num = (n: number) => String(n);

  return (
    <div
      className={`rounded-2xl p-5 transition-all ${
        current
          ? 'bg-gradient-to-br from-amber-50 via-white to-coral-50 ring-2 ring-amber-300 shadow-raised'
          : 'border-2 border-dashed border-teal-200 bg-white/70'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          {current ? (
            <>
              <p className="flex items-center gap-2 text-xs font-semibold text-amber-700">
                <span className="relative flex h-2.5 w-2.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-75 motion-reduce:hidden" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-amber-500" />
                </span>
                {t('inRoom')}
              </p>
              <p className="text-xl font-bold text-navy mt-1">
                {current.queue_number != null && <span className="text-amber-700">#{current.queue_number} — </span>}
                {current.patient_name ?? t('unknown')}
              </p>
              {current.chief_complaint && <p className="text-sm text-gray-600 mt-1">{current.chief_complaint}</p>}
            </>
          ) : (
            <p className="text-gray-500 text-sm">{t('noneInRoom')}</p>
          )}
          <p className="text-sm text-gray-500 mt-2">
            {next ? (
              <>
                {t('next')}:{' '}
                {next.queue_number != null && <span className="font-semibold text-navy">#{next.queue_number}</span>}{' '}
                {next.patient_name ?? t('unknown')}
                {waitingCount > 1 && (
                  <span>
                    {' '}
                    · {num(waitingCount)} {t('waiting')}
                  </span>
                )}
              </>
            ) : (
              t('noNext')
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {current && canExam && (
            <OpenExamButton
              key={current.key}
              lang={lang}
              bookingId={current.booking_id}
              queueId={current.queue_id}
              className="px-5 py-2.5 bg-coral-600 hover:bg-coral-700 shadow-glow-coral text-white rounded-xl text-sm font-bold transition-colors"
            >
              {t('openExam')}
            </OpenExamButton>
          )}
          {current && canExam && (
            <OpenExamButton
              key={`${current.key}-rx`}
              lang={lang}
              bookingId={current.booking_id}
              queueId={current.queue_id}
              write="prescription"
              className="px-5 py-2.5 bg-white border border-teal-600 text-teal-700 hover:bg-teal-50 rounded-xl text-sm font-bold transition-colors"
            >
              💊 {t('prescribe')}
            </OpenExamButton>
          )}
          {current && (
            <button
              type="button"
              onClick={() => onDone(current)}
              disabled={busy}
              className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-sm font-semibold shadow-sm transition-colors"
            >
              ✓ {t('markDone')}
            </button>
          )}
          <button
            type="button"
            onClick={onCallNext}
            disabled={busy || waitingCount === 0}
            className="px-5 py-2.5 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl text-sm font-bold shadow-sm transition-colors"
          >
            ⏭ {t('callNext')}
            {waitingCount > 0 ? ` (${num(waitingCount)})` : ''}
          </button>
        </div>
      </div>
      {footer}
    </div>
  );
}

interface TodayRow extends NowSeeingPatient {
  state: string;
}

interface TodayResponse {
  has_clinic: boolean;
  viewer_role?: 'doctor' | 'assistant';
  rows: TodayRow[];
}

const REFRESH_MS = 30_000;

/** Today's queue in pieces: who is in the room, who is waiting (in queue order). */
export function queueParts<R extends { state: string; queue_number: number | null }>(rows: R[]) {
  const current = rows.find((r) => r.state === 'called') ?? null;
  const waiting = rows
    .filter((r) => r.state === 'waiting')
    .sort((a, b) => (a.queue_number ?? Infinity) - (b.queue_number ?? Infinity));
  return { current, waiting, next: waiting[0] ?? null };
}

/** The card on its own, loading today's queue — shown only on a clinic day with a queue. */
export function NowSeeingPanel({ lang }: { lang: Lang }) {
  const t = (k: keyof typeof T) => T[k][lang];
  const view = useDoctorView();
  const [data, setData] = useState<TodayResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // "I'm at": the clinic this device works at today (stage D).
  const workPlace = useWorkPlace();

  // Only the newest request may fill the screen: after a clinic switch (or on
  // first load) an older answer can arrive last, for the wrong clinic.
  const latest = useRef(0);

  const load = useCallback(async () => {
    const mine = ++latest.current;
    try {
      const res = await fetch(`/api/doctor/today?locale=${lang}${placeQuery(workPlace)}`, { cache: 'no-store' });
      if (!res.ok) return;
      const next = (await res.json()) as TodayResponse;
      if (mine === latest.current) setData(next);
    } catch {
      // Keep what is shown; the next refresh tries again.
    }
  }, [lang, workPlace]);

  useEffect(() => {
    void load();
    const timer = setInterval(load, REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  async function run(action: 'call_next' | 'complete', payload: Record<string, unknown> = {}) {
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/doctor/today', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, locale: lang, location_id: storedWorkPlace() ?? undefined, ...payload }),
      });
      const result = (await res.json().catch(() => ({}))) as { success?: boolean; error?: string };
      if (!res.ok || !result.success) setError(result.error ?? t('failed'));
      await load();
    } catch {
      setError(t('failed'));
    } finally {
      setBusy(false);
    }
  }

  if (!data || !data.has_clinic) return null;
  const { current, waiting, next } = queueParts(data.rows);
  // Nothing in the room and nobody waiting: the day has not started, or is over.
  if (!current && waiting.length === 0) return null;

  return (
    <NowSeeingCard
      lang={lang}
      current={current}
      next={next}
      waitingCount={waiting.length}
      canExam={(view?.role ?? data.viewer_role) !== 'assistant'}
      busy={busy}
      onDone={(p) => void run('complete', { queue_id: p.queue_id, booking_id: p.booking_id })}
      onCallNext={() => void run('call_next')}
      footer={
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
          {error ? <span className="text-rose-700">{error}</span> : <span />}
          <Link href={`/${lang}/doctor/today`} className="font-medium text-teal-700 hover:text-teal-800">
            {t('today')} {lang === 'ar' ? '←' : '→'}
          </Link>
        </div>
      }
    />
  );
}
