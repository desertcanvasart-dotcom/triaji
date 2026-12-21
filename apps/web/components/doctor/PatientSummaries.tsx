'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { avatarClass, initials } from '@/lib/ui/avatar';

type Lang = 'ar' | 'en';

interface Note {
  date: string | null;
  complaint: string | null;
  assessment: string | null;
  plan: string | null;
  follow_up: string | null;
}

interface PatientSummary {
  patient_id: string;
  name: string | null;
  phone: string;
  visits: number;
  no_shows: number;
  first_visit: string | null;
  last_visit: string | null;
  last_booking_id: string | null;
  next_visit: string | null;
  next_booking_id: string | null;
  note: Note | null;
}

const T = {
  title: { ar: 'ملخصات المرضى', en: 'Patient summaries' },
  subtitle: {
    ar: 'كل مريض كشف عندك في سطر واحد: زياراته، آخر تشخيص وخطة علاج، وميعاده الجاي.',
    en: 'Every patient you have seen at a glance: visits, the latest assessment and plan, and their next appointment.',
  },
  search: { ar: 'دوّر بالاسم أو آخر أرقام الموبايل…', en: 'Search by name or phone digits…' },
  patients: { ar: 'مريض', en: 'patients' },
  withNext: { ar: 'عندهم ميعاد جاي', en: 'with an upcoming visit' },
  noNote: { ar: 'بدون ملاحظات', en: 'without notes' },
  visits: { ar: 'زيارة', en: 'visits' },
  visit: { ar: 'زيارة', en: 'visit' },
  firstTime: { ar: 'أول مرة', en: 'First visit' },
  noShows: { ar: 'غياب', en: 'no-show' },
  last: { ar: 'آخر زيارة', en: 'Last visit' },
  next: { ar: 'الميعاد الجاي', en: 'Next visit' },
  complaint: { ar: 'الشكوى', en: 'Complaint' },
  assessment: { ar: 'التشخيص', en: 'Assessment' },
  plan: { ar: 'الخطة', en: 'Plan' },
  followUp: { ar: 'المتابعة', en: 'Follow-up' },
  noNoteYet: { ar: 'لسه مفيش ملاحظات كشف للمريض ده.', en: 'No visit notes for this patient yet.' },
  openVisit: { ar: 'افتح آخر كشف', en: 'Open last visit' },
  openNext: { ar: 'افتح الميعاد', en: 'Open appointment' },
  message: { ar: '💬 راسله', en: '💬 Message' },
  empty: { ar: 'لسه مفيش مرضى. أول ما حد يحجز عندك هيظهر هنا.', en: 'No patients yet. Anyone who books with you will appear here.' },
  noMatch: { ar: 'مفيش نتايج للبحث ده.', en: 'Nothing matches that search.' },
  failed: { ar: 'تعذّر تحميل المرضى', en: 'Could not load your patients' },
  retry: { ar: 'حاول تاني', en: 'Try again' },
  more: { ar: 'بيظهر أحدث ٣٠٠ مريض — استخدم البحث للباقي.', en: 'Showing the 300 most recent — search to find others.' },
} as const;

const NUM_LOCALE: Record<Lang, string> = { ar: 'ar-EG', en: 'en-GB' };

/** Appointment times are a floating clinic wall clock: format them in UTC. */
function fmtDay(iso: string | null, lang: Lang): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString(NUM_LOCALE[lang], { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
}
function fmtWhen(iso: string, lang: Lang): string {
  const d = new Date(iso);
  return `${d.toLocaleDateString(NUM_LOCALE[lang], { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })} · ${d.toLocaleTimeString(NUM_LOCALE[lang], { timeZone: 'UTC', hour: 'numeric', minute: '2-digit' })}`;
}

export default function PatientSummaries({ lang }: { lang: Lang }) {
  const t = (k: keyof typeof T) => T[k][lang];
  const [q, setQ] = useState('');
  const [data, setData] = useState<{ patients: PatientSummary[]; total: number } | null>(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let alive = true;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/doctor/patient-summaries?locale=${lang}&q=${encodeURIComponent(q)}`, { cache: 'no-store' });
        if (res.status === 401) {
          window.location.href = `/${lang}/doctor/login`;
          return;
        }
        const json = (await res.json()) as { patients?: PatientSummary[]; total?: number; error?: string };
        if (!alive) return;
        if (!res.ok) {
          setError(json.error ?? t('failed'));
          return;
        }
        setError('');
        setData({ patients: json.patients ?? [], total: json.total ?? 0 });
      } catch {
        if (alive) setError(t('failed'));
      }
    }, q ? 250 : 0);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, lang, reload]);

  const list = data?.patients ?? [];
  const withNext = list.filter((p) => p.next_visit).length;
  const noNote = list.filter((p) => !p.note && p.visits > 0).length;

  return (
    <div className="space-y-5">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-teal-700 via-teal-600 to-emerald-500 p-6 text-white shadow-lg shadow-teal-900/10">
        <div className="pointer-events-none absolute -top-16 end-[-3rem] h-48 w-48 rounded-full bg-white/10" />
        <div className="pointer-events-none absolute -bottom-20 start-10 h-40 w-40 rounded-full bg-emerald-300/20" />
        <h1 className="relative text-2xl font-bold">📋 {t('title')}</h1>
        <p className="relative mt-1 max-w-2xl text-sm text-teal-50">{t('subtitle')}</p>
        {data && !q && (
          <div className="relative mt-4 flex flex-wrap gap-2 text-sm">
            <span className="rounded-full bg-white/15 px-3 py-1 font-semibold backdrop-blur">
              {data.total.toLocaleString(NUM_LOCALE[lang])} {t('patients')}
            </span>
            <span className="rounded-full bg-white/15 px-3 py-1 backdrop-blur">
              📅 {withNext.toLocaleString(NUM_LOCALE[lang])} {t('withNext')}
            </span>
            {noNote > 0 && (
              <span className="rounded-full bg-amber-300/25 px-3 py-1 backdrop-blur">
                ✍️ {noNote.toLocaleString(NUM_LOCALE[lang])} {t('noNote')}
              </span>
            )}
          </div>
        )}
      </section>

      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={t('search')}
        className="w-full rounded-2xl border border-gray-200 bg-white px-4 py-3 text-sm shadow-sm focus:border-teal-400 focus:outline-none focus:ring-4 focus:ring-teal-100"
      />

      {error && (
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-rose-50 p-4 text-sm text-rose-800">
          <span>{error}</span>
          <button type="button" onClick={() => setReload((n) => n + 1)} className="font-semibold underline">
            {t('retry')}
          </button>
        </div>
      )}

      {!data && !error && (
        <div className="grid gap-4 md:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-44 animate-pulse rounded-3xl bg-white shadow-sm" />
          ))}
        </div>
      )}

      {data && list.length === 0 && (
        <div className="rounded-3xl border border-dashed border-teal-200 bg-teal-50/50 p-10 text-center text-sm text-teal-900">
          <p className="mb-2 text-4xl">🩺</p>
          {q ? t('noMatch') : t('empty')}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {list.map((p) => (
          <article
            key={p.patient_id}
            className="group flex flex-col rounded-3xl border border-gray-100 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
          >
            <header className="flex items-start gap-3">
              <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-base font-bold ${avatarClass(p.patient_id)}`}>
                {initials(p.name)}
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-base font-bold text-gray-900">{p.name ?? '—'}</h2>
                <p className="text-xs text-gray-500" dir="ltr">{p.phone}</p>
              </div>
              <div className="flex flex-col items-end gap-1">
                <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-800">
                  {p.visits === 0
                    ? t('firstTime')
                    : `${p.visits.toLocaleString(NUM_LOCALE[lang])} ${p.visits === 1 ? t('visit') : t('visits')}`}
                </span>
                {p.no_shows > 0 && (
                  <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700">
                    {p.no_shows.toLocaleString(NUM_LOCALE[lang])} {t('noShows')}
                  </span>
                )}
              </div>
            </header>

            <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-2xl bg-slate-50 p-2.5">
                <p className="text-slate-500">{t('last')}</p>
                <p className="font-semibold text-slate-900">{fmtDay(p.last_visit, lang)}</p>
              </div>
              <div className={`rounded-2xl p-2.5 ${p.next_visit ? 'bg-amber-50' : 'bg-slate-50'}`}>
                <p className={p.next_visit ? 'text-amber-700' : 'text-slate-500'}>{t('next')}</p>
                <p className={`font-semibold ${p.next_visit ? 'text-amber-900' : 'text-slate-400'}`}>
                  {p.next_visit ? fmtWhen(p.next_visit, lang) : '—'}
                </p>
              </div>
            </div>

            <div className="mt-3 flex-1 space-y-1.5 rounded-2xl border-s-4 border-teal-400 bg-teal-50/40 px-3 py-2.5 text-sm">
              {p.note ? (
                <>
                  {p.note.assessment && (
                    <p><span className="font-semibold text-teal-800">{t('assessment')}: </span><span className="text-gray-800">{p.note.assessment}</span></p>
                  )}
                  {p.note.plan && (
                    <p><span className="font-semibold text-teal-800">{t('plan')}: </span><span className="text-gray-800">{p.note.plan}</span></p>
                  )}
                  {!p.note.assessment && !p.note.plan && p.note.complaint && (
                    <p><span className="font-semibold text-teal-800">{t('complaint')}: </span><span className="text-gray-800">{p.note.complaint}</span></p>
                  )}
                  {p.note.follow_up && (
                    <p className="text-xs text-gray-600">🔁 {t('followUp')}: {p.note.follow_up}</p>
                  )}
                  {p.note.date && <p className="text-[11px] text-gray-400">{fmtDay(p.note.date, lang)}</p>}
                </>
              ) : (
                <p className="text-gray-500">{t('noNoteYet')}</p>
              )}
            </div>

            <footer className="mt-4 flex flex-wrap gap-2">
              {p.last_booking_id && (
                <Link
                  href={`/${lang}/doctor/consultation/${p.last_booking_id}`}
                  className="rounded-xl bg-gradient-to-br from-teal-600 to-emerald-500 px-3.5 py-2 text-xs font-semibold text-white shadow-sm shadow-teal-700/20 hover:brightness-105"
                >
                  {t('openVisit')}
                </Link>
              )}
              {!p.last_booking_id && p.next_booking_id && (
                <Link
                  href={`/${lang}/doctor/consultation/${p.next_booking_id}`}
                  className="rounded-xl bg-gradient-to-br from-teal-600 to-emerald-500 px-3.5 py-2 text-xs font-semibold text-white shadow-sm shadow-teal-700/20 hover:brightness-105"
                >
                  {t('openNext')}
                </Link>
              )}
              <Link
                href={`/${lang}/doctor/messages?patient=${p.patient_id}`}
                className="rounded-xl border border-teal-200 bg-white px-3.5 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-50"
              >
                {t('message')}
              </Link>
            </footer>
          </article>
        ))}
      </div>

      {data && data.total > list.length && <p className="text-center text-xs text-gray-500">{t('more')}</p>}
    </div>
  );
}
