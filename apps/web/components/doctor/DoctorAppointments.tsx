'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Lang } from '@triaji/shared/i18n';
import {
  CANCELLED_BY_LABEL,
  CLINIC_CANCEL_REASONS,
  cancelReasonLabel,
  type CancelledBy,
} from '@triaji/shared/constants/cancellation';
import { formatSlotClock } from '@/lib/slots';
import ChoiceInput from './ChoiceInput';

/**
 * "كل المواعيد": every booking of the doctor, with a status filter, dates,
 * a name/phone search and the row actions confirm / done / missed / cancel
 * (GET + PUT /api/doctor/appointments). Doctor and assistants.
 */

type Status = 'pending' | 'confirmed' | 'completed' | 'no_show' | 'cancelled';

interface Row {
  id: string;
  appointment_datetime: string;
  appointment_type: string | null;
  status: Status;
  /** Pending because the patient still has to pay online. */
  awaiting_payment?: boolean;
  cancellation_reason: string | null;
  cancelled_by: string | null;
  booked_by_role: string | null;
  patient_name: string | null;
  patient_phone: string | null;
  location_id: string | null;
}

interface Place {
  id: string;
  name_ar: string;
  name_en: string | null;
  is_main: boolean;
}

interface ListResponse {
  rows: Row[];
  total: number;
  page: number;
  page_size: number;
  counts: Record<Status, number>;
  locations?: Place[];
}

const STATUSES: Status[] = ['pending', 'confirmed', 'completed', 'no_show', 'cancelled'];

const T = {
  clinic: { ar: 'العيادة', en: 'Clinic' },
  allClinics: { ar: 'كل العيادات', en: 'All clinics' },
  title: { ar: 'كل المواعيد', en: 'All appointments' },
  subtitle: {
    ar: 'كل حجوزاتك في مكان واحد: دوّر، صفّي بالحالة والتاريخ، وأكّد أو الغي من هنا.',
    en: 'All your bookings in one place: search, filter by status and date, confirm or cancel from here.',
  },
  all: { ar: 'الكل', en: 'All' },
  from: { ar: 'من', en: 'From' },
  to: { ar: 'إلى', en: 'To' },
  search: { ar: 'دوّر باسم المريض أو رقمه', en: 'Search by patient name or phone' },
  upcoming: { ar: 'الجاية', en: 'Upcoming' },
  clear: { ar: 'مسح', en: 'Clear' },
  date: { ar: 'التاريخ', en: 'Date' },
  time: { ar: 'الوقت', en: 'Time' },
  patient: { ar: 'المريض', en: 'Patient' },
  type: { ar: 'النوع', en: 'Type' },
  status: { ar: 'الحالة', en: 'Status' },
  actions: { ar: 'إجراءات', en: 'Actions' },
  confirm: { ar: 'تأكيد', en: 'Confirm' },
  done: { ar: 'منتهي', en: 'Done' },
  missed: { ar: 'فائت', en: 'Missed' },
  cancel: { ar: 'إلغاء', en: 'Cancel' },
  inPerson: { ar: 'عيادة', en: 'In person' },
  online: { ar: 'أونلاين', en: 'Online' },
  empty: { ar: 'مفيش مواعيد بالشروط دي.', en: 'No appointments match.' },
  failed: { ar: 'حصل خطأ، حاول تاني', en: 'Something went wrong, please try again' },
  prev: { ar: 'السابق', en: 'Previous' },
  next: { ar: 'التالي', en: 'Next' },
  of: { ar: 'من', en: 'of' },
  cancelTitle: { ar: 'إلغاء الموعد', en: 'Cancel appointment' },
  cancelReason: { ar: 'سبب الإلغاء', en: 'Reason' },
  cancelNote: { ar: 'ملاحظة (اختياري)', en: 'Note (optional)' },
  cancelGo: { ar: 'إلغاء الموعد', en: 'Cancel appointment' },
  back: { ar: 'رجوع', en: 'Back' },
  by: { ar: 'بواسطة', en: 'by' },
} as const;

const STATUS_LABEL: Record<Status, { ar: string; en: string; cls: string }> = {
  pending: { ar: 'قيد الانتظار', en: 'Pending', cls: 'bg-amber-50 text-amber-800 ring-amber-200' },
  confirmed: { ar: 'مؤكد', en: 'Confirmed', cls: 'bg-teal-50 text-teal-800 ring-teal-200' },
  completed: { ar: 'منتهي', en: 'Done', cls: 'bg-emerald-50 text-emerald-800 ring-emerald-200' },
  no_show: { ar: 'فائت', en: 'Missed', cls: 'bg-rose-50 text-rose-800 ring-rose-200' },
  cancelled: { ar: 'ملغي', en: 'Cancelled', cls: 'bg-gray-100 text-gray-600 ring-gray-200' },
};

const AWAITING_PAYMENT = { ...STATUS_LABEL.pending, ar: 'في انتظار الدفع', en: 'Awaiting payment' };

const NUM_LOCALE: Record<Lang, string> = { ar: 'ar-EG', en: 'en-GB' };

/** Today in Cairo as YYYY-MM-DD (appointments are stored as clinic wall clock). */
function cairoToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
}

/** The clinic's wall clock now, comparable with appointment_datetime. */
function floatingNowMs(): number {
  const p: Record<string, number> = {};
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
  for (const part of fmt.formatToParts(new Date())) if (part.type !== 'literal') p[part.type] = Number(part.value);
  return Date.UTC(p.year ?? 0, (p.month ?? 1) - 1, p.day ?? 1, p.hour ?? 0, p.minute ?? 0);
}

export default function DoctorAppointments({ lang }: { lang: Lang }) {
  const t = (k: keyof typeof T) => T[k][lang];
  const [status, setStatus] = useState<Status | 'all'>('all');
  const [from, setFrom] = useState(cairoToday());
  const [to, setTo] = useState('');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [location, setLocation] = useState('');
  const [data, setData] = useState<ListResponse | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState<Row | null>(null);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');

  // Search waits until typing pauses.
  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(q.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [q]);

  const load = useCallback(async () => {
    const sp = new URLSearchParams({ locale: lang, status, page: String(page) });
    if (from) sp.set('from', from);
    if (to) sp.set('to', to);
    if (query) sp.set('q', query);
    if (location) sp.set('location', location);
    try {
      const res = await fetch(`/api/doctor/appointments?${sp}`, { cache: 'no-store' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(body.error || T.failed[lang]);
        return;
      }
      setError('');
      setData(body as ListResponse);
    } catch {
      setError(T.failed[lang]);
    }
  }, [lang, status, page, from, to, query, location]);

  useEffect(() => {
    load();
  }, [load]);

  const places = data?.locations ?? [];
  const several = places.length > 1;
  const placeName = (id: string | null) => {
    const p = places.find((x) => x.id === id);
    return p ? (lang === 'en' ? p.name_en || p.name_ar : p.name_ar) : '—';
  };

  async function change(row: Row, next: Status, extra: Record<string, unknown> = {}) {
    setBusy(row.id);
    setError('');
    try {
      const res = await fetch(`/api/doctor/appointments/${row.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: next, locale: lang, ...extra }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(body.error || t('failed'));
        return;
      }
      setCancelling(null);
      await load();
    } catch {
      setError(t('failed'));
    } finally {
      setBusy(null);
    }
  }

  const n = (v: number) => v.toLocaleString(NUM_LOCALE[lang]);
  const total = data ? STATUSES.reduce((s, k) => s + (data.counts[k] ?? 0), 0) : 0;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;
  const nowMs = floatingNowMs();

  const chip = (key: Status | 'all', label: string, count: number | null) => (
    <button
      key={key}
      type="button"
      onClick={() => {
        setStatus(key);
        setPage(1);
      }}
      aria-pressed={status === key}
      className={`rounded-full px-3 py-1.5 text-sm ring-1 ring-inset transition-colors ${
        status === key ? 'bg-teal-600 text-white ring-teal-600' : 'bg-white text-gray-700 ring-gray-200 hover:bg-gray-50'
      }`}
    >
      {label}
      {count !== null && <span className="ms-1.5 opacity-75">{n(count)}</span>}
    </button>
  );

  return (
    <div className="space-y-4">
      <div className="relative overflow-hidden rounded-3xl bg-brand-gradient p-5 sm:p-6 text-white shadow-raised before:pointer-events-none before:absolute before:-top-16 before:end-[-3rem] before:h-48 before:w-48 before:rounded-full before:bg-white/10 before:content-['']">
        <h1 className="flex items-center gap-2 text-2xl font-bold text-white">
          <span aria-hidden>📋</span>
          {t('title')}
        </h1>
        <p className="text-sm text-white/85">{t('subtitle')}</p>
      </div>

      <div className="space-y-3 rounded-2xl bg-white p-4 shadow-card">
        <div className="flex flex-wrap gap-2">
          {chip('all', t('all'), data ? total : null)}
          {STATUSES.map((s) => chip(s, STATUS_LABEL[s][lang], data ? data.counts[s] ?? 0 : null))}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm text-gray-600">
            <span className="mb-1 block">{t('from')}</span>
            <input
              type="date"
              dir="ltr"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-gray-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
            />
          </label>
          <label className="text-sm text-gray-600">
            <span className="mb-1 block">{t('to')}</span>
            <input
              type="date"
              dir="ltr"
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-gray-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
            />
          </label>
          {several && (
            <label className="flex items-center gap-2 text-sm text-gray-600">
              {t('clinic')}
              <select
                value={location}
                onChange={(e) => {
                  setLocation(e.target.value);
                  setPage(1);
                }}
                className="rounded-xl border border-gray-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
              >
                <option value="">{t('allClinics')}</option>
                {places.map((p) => (
                  <option key={p.id} value={p.id}>
                    {lang === 'en' ? p.name_en || p.name_ar : p.name_ar}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="min-w-[14rem] flex-1 text-sm text-gray-600">
            <span className="sr-only">{t('search')}</span>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t('search')}
              className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-sm focus:border-teal-500 focus:bg-white focus:outline-none"
            />
          </label>
          <button
            type="button"
            onClick={() => {
              setFrom(cairoToday());
              setTo('');
              setPage(1);
            }}
            className="rounded-xl border border-gray-200 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"
          >
            {t('upcoming')}
          </button>
          <button
            type="button"
            onClick={() => {
              setFrom('');
              setTo('');
              setQ('');
              setStatus('all');
              setLocation('');
              setPage(1);
            }}
            className="rounded-xl border border-gray-200 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"
          >
            {t('clear')}
          </button>
        </div>
      </div>

      {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}

      <div className="overflow-x-auto rounded-2xl bg-white shadow-card">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-gray-500">
            <tr>
              <th className="px-4 py-3 text-start font-medium">{t('date')}</th>
              <th className="px-4 py-3 text-start font-medium">{t('time')}</th>
              <th className="px-4 py-3 text-start font-medium">{t('patient')}</th>
              <th className="px-4 py-3 text-start font-medium">{t('type')}</th>
              {several && <th className="px-4 py-3 text-start font-medium">{t('clinic')}</th>}
              <th className="px-4 py-3 text-start font-medium">{t('status')}</th>
              <th className="px-4 py-3 text-start font-medium">{t('actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {data === null ? (
              [1, 2, 3].map((i) => (
                <tr key={i}>
                  <td colSpan={several ? 7 : 6} className="px-4 py-3">
                    <div className="h-6 animate-pulse rounded bg-gray-100" />
                  </td>
                </tr>
              ))
            ) : data.rows.length === 0 ? (
              <tr>
                <td colSpan={several ? 7 : 6} className="px-4 py-10 text-center text-gray-400">
                  {t('empty')}
                </td>
              </tr>
            ) : (
              data.rows.map((r) => {
                const when = Date.parse(r.appointment_datetime);
                const past = when <= nowMs;
                const label = r.awaiting_payment ? AWAITING_PAYMENT : (STATUS_LABEL[r.status] ?? STATUS_LABEL.pending);
                const canConfirm = r.status === 'pending';
                const canCancel = (r.status === 'pending' || r.status === 'confirmed') && !past;
                const canFinish = r.status === 'confirmed' && past;
                return (
                  <tr key={r.id} className="align-middle">
                    <td className="whitespace-nowrap px-4 py-3 text-gray-700" dir="ltr">
                      {r.appointment_datetime.slice(0, 10)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-gray-700" dir="ltr">
                      {formatSlotClock(r.appointment_datetime)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-gray-900">{r.patient_name || '—'}</div>
                      {r.patient_phone && (
                        <div className="text-xs text-gray-500" dir="ltr">
                          {r.patient_phone}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-gray-600">
                      {r.appointment_type === 'telehealth' ? t('online') : t('inPerson')}
                    </td>
                    {several && <td className="px-4 py-3 text-gray-600">{placeName(r.location_id)}</td>}
                    <td className="px-4 py-3">
                      <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs ring-1 ring-inset ${label.cls}`}>
                        {label[lang]}
                      </span>
                      {r.status === 'cancelled' && (r.cancellation_reason || r.cancelled_by) && (
                        <div className="mt-1 text-xs text-gray-500">
                          {cancelReasonLabel(r.cancellation_reason, lang)}
                          {r.cancelled_by && CANCELLED_BY_LABEL[r.cancelled_by as CancelledBy]
                            ? ` · ${t('by')} ${CANCELLED_BY_LABEL[r.cancelled_by as CancelledBy][lang]}`
                            : ''}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        {canConfirm && (
                          <button
                            type="button"
                            disabled={busy === r.id}
                            onClick={() => change(r, 'confirmed')}
                            className="rounded-lg bg-teal-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-teal-700 disabled:opacity-50"
                          >
                            {t('confirm')}
                          </button>
                        )}
                        {canFinish && (
                          <>
                            <button
                              type="button"
                              disabled={busy === r.id}
                              onClick={() => change(r, 'completed')}
                              className="rounded-lg border border-emerald-200 px-2.5 py-1 text-xs text-emerald-800 hover:bg-emerald-50 disabled:opacity-50"
                            >
                              {t('done')}
                            </button>
                            <button
                              type="button"
                              disabled={busy === r.id}
                              onClick={() => change(r, 'no_show')}
                              className="rounded-lg border border-rose-200 px-2.5 py-1 text-xs text-rose-800 hover:bg-rose-50 disabled:opacity-50"
                            >
                              {t('missed')}
                            </button>
                          </>
                        )}
                        {canCancel && (
                          <button
                            type="button"
                            disabled={busy === r.id}
                            onClick={() => {
                              setCancelling(r);
                              setReason('');
                              setNote('');
                            }}
                            className="rounded-lg border border-gray-200 px-2.5 py-1 text-xs text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                          >
                            {t('cancel')}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {data && data.total > data.page_size && (
        <div className="flex items-center justify-center gap-3 text-sm text-gray-600">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
            className="rounded-xl border border-gray-200 px-3 py-1.5 hover:bg-gray-50 disabled:opacity-40"
          >
            {t('prev')}
          </button>
          <span>
            {n(page)} {t('of')} {n(pages)}
          </span>
          <button
            type="button"
            disabled={page >= pages}
            onClick={() => setPage((p) => p + 1)}
            className="rounded-xl border border-gray-200 px-3 py-1.5 hover:bg-gray-50 disabled:opacity-40"
          >
            {t('next')}
          </button>
        </div>
      )}

      {cancelling && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md space-y-4 rounded-2xl bg-white p-5 shadow-raised">
            <h2 className="text-lg font-semibold text-navy">{t('cancelTitle')}</h2>
            <p className="text-sm text-gray-600">
              {cancelling.patient_name || '—'} · <span dir="ltr">{cancelling.appointment_datetime.slice(0, 10)}</span>{' '}
              <span dir="ltr">{formatSlotClock(cancelling.appointment_datetime)}</span>
            </p>
            <fieldset className="space-y-2">
              <legend className="mb-1 text-sm font-medium text-gray-800">{t('cancelReason')}</legend>
              {CLINIC_CANCEL_REASONS.map((r) => (
                <label key={r.code} className="flex items-center gap-2 text-sm text-gray-700">
                  <input
                    type="radio"
                    name="cancel-reason"
                    value={r.code}
                    checked={reason === r.code}
                    onChange={() => setReason(r.code)}
                    className="text-teal-600 focus:ring-teal-500"
                  />
                  {r[lang]}
                </label>
              ))}
            </fieldset>
            <label className="block text-sm text-gray-800">
              <span className="mb-1 block">{t('cancelNote')}</span>
              <ChoiceInput
                kind="cancel_note"
                side={lang}
                lang={lang}
                multiline
                value={note}
                onChange={setNote}
                rows={2}
                className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
              />
            </label>
            {error && <p className="text-sm text-rose-700">{error}</p>}
            <div className="flex gap-2">
              <button
                type="button"
                disabled={!reason || busy === cancelling.id}
                onClick={() => change(cancelling, 'cancelled', { reason, note })}
                className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {t('cancelGo')}
              </button>
              <button
                type="button"
                onClick={() => setCancelling(null)}
                className="rounded-xl border border-gray-200 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
              >
                {t('back')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
