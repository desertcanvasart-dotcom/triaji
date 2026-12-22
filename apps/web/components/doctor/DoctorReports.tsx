'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import ReportDetails from './ReportDetails';
import Link from 'next/link';
import type { Lang } from '@triaji/shared/i18n';
import { expenseCategoryLabel } from '@/lib/doctor/expenses';

const T = {
  allClinics:  { ar: 'كل العيادات', en: 'All clinics' },
  clinic:      { ar: 'العيادة', en: 'Clinic' },
  clinicNote:  {
    ar: 'المصروفات واللي بتدفعه شركات التأمين وصافي الربح بيتحسبوا لكل العيادات مع بعض، فمش ظاهرين هنا.',
    en: 'Expenses, insurer payments and net profit are kept for all clinics together, so they are not shown here.',
  },
  title:       { ar: 'التقارير', en: 'Reports' },
  subtitle:    {
    ar: 'أرقام عيادتك في الفترة اللي تختارها: المرضى، المواعيد، والدخل.',
    en: 'Your practice in numbers for the period you pick: patients, appointments and income.',
  },
  thisMonth:   { ar: 'الشهر ده', en: 'This month' },
  lastMonth:   { ar: 'الشهر اللي فات', en: 'Last month' },
  last7:       { ar: 'آخر ٧ أيام', en: 'Last 7 days' },
  thisYear:    { ar: 'السنة دي', en: 'This year' },
  from:        { ar: 'من', en: 'From' },
  to:          { ar: 'إلى', en: 'To' },
  show:        { ar: 'عرض', en: 'Show' },
  seen:        { ar: 'مرضى اتكشف عليهم', en: 'Patients seen' },
  walkIns:     { ar: 'منهم بدون حجز', en: 'of them walk-ins' },
  avgWait:     { ar: 'متوسط الانتظار', en: 'Average wait' },
  minutes:     { ar: 'دقيقة', en: 'min' },
  noShowRate:  { ar: 'نسبة عدم الحضور', en: 'No-show rate' },
  noShowOf:    { ar: 'محضروش من أصل', en: 'missed out of' },
  appointments:{ ar: 'مواعيد', en: 'appointments' },
  billed:      { ar: 'المطلوب من المرضى', en: 'Billed to patients' },
  invoices:    { ar: 'فاتورة', en: 'invoices' },
  collected:   { ar: 'اللي اتحصّل', en: 'Collected' },
  outstanding: { ar: 'لسه متحصّلش', en: 'Still owed' },
  insurance:   { ar: 'على التأمين', en: 'On insurance' },
  insShare:    { ar: 'من إجمالي الدخل', en: 'of total income' },
  insReceived: { ar: 'استلمت من الشركات', en: 'received from insurers' },
  insLink:     { ar: 'تحصيلات التأمين', en: 'Insurer collections' },
  byInsurer:   { ar: 'المستلم من شركات التأمين', en: 'Received from insurers' },
  discounts:   { ar: 'خصومات', en: 'Discounts' },
  cancelled:   { ar: 'مواعيد اتلغت', en: 'Cancelled appointments' },
  byDay:       { ar: 'يوم بيوم', en: 'Day by day' },
  byMonth:     { ar: 'شهر بشهر', en: 'Month by month' },
  date:        { ar: 'التاريخ', en: 'Date' },
  month:       { ar: 'الشهر', en: 'Month' },
  byType:      { ar: 'حسب نوع الكشف', en: 'By visit type' },
  type:        { ar: 'النوع', en: 'Type' },
  noType:      { ar: 'بدون نوع', en: 'No type' },
  byMethod:    { ar: 'طرق الدفع', en: 'How patients paid' },
  spent:       { ar: 'المصروفات', en: 'Expenses' },
  netProfit:   { ar: 'صافي الربح', en: 'Net profit' },
  netLoss:     { ar: 'صافي الخسارة', en: 'Net loss' },
  profitHint:  { ar: 'اللي اتحصّل من المرضى وشركات التأمين ناقص كل المصروفات (المدفوع وغير المدفوع)', en: 'Collected from patients and insurers, minus all expenses, paid or not' },
  noExpenses:  { ar: 'مفيش مصروفات متسجّلة', en: 'No expenses recorded' },
  unpaidPart:  { ar: 'منها لسه متدفعش', en: 'of which not yet paid' },
  addExpenses: { ar: 'سجّل المصروفات', en: 'Record expenses' },
  bySpend:     { ar: 'المصروفات حسب الفئة', en: 'Expenses by category' },
  egp:         { ar: 'ج.م', en: 'EGP' },
  empty:       { ar: 'مفيش بيانات في الفترة دي.', en: 'Nothing recorded in this period.' },
  noProfile:   {
    ar: 'حسابك لسه مش مربوط بملف طبيب، فمفيش أرقام تتعرض.',
    en: 'Your account is not linked to a doctor profile yet, so there is nothing to report.',
  },
  loadFailed:  { ar: 'تعذر تحميل التقارير', en: 'Could not load the reports' },
  loading:     { ar: 'جاري التحميل…', en: 'Loading…' },
  note:        {
    ar: 'المحصّل بيتحسب في يوم الدفع، والمطلوب في يوم الفاتورة — عشان كده ممكن يختلفوا في نفس اليوم.',
    en: 'Collected is counted on the day it was paid, billed on the invoice day, so the two can differ within a day.',
  },
};

const METHODS: Record<string, { ar: string; en: string }> = {
  cash: { ar: 'كاش', en: 'Cash' },
  card: { ar: 'فيزا', en: 'Card' },
  insurance: { ar: 'تأمين', en: 'Insurance' },
  bank_transfer: { ar: 'تحويل بنكي', en: 'Bank transfer' },
  partial_insurance: { ar: 'تأمين جزئي', en: 'Part insurance' },
};

interface Report {
  from: string;
  to: string;
  has_profile: boolean;
  visits: { seen: number; no_show: number; left: number; walk_ins: number; avg_wait_minutes: number | null };
  appointments: { total: number; completed: number; no_show: number; cancelled: number; upcoming: number; no_show_rate: number | null };
  income: {
    invoices: number;
    subtotal_egp: number;
    discount_egp: number;
    insurance_egp: number;
    billed_egp: number;
    collected_egp: number;
    outstanding_egp: number;
    insurance_share: number | null;
  };
  by_day: { date: string; seen: number; billed_egp: number; collected_egp: number }[];
  by_visit_type: { name: string; invoices: number; billed_egp: number }[];
  by_method: { method: string; collected_egp: number }[];
  expenses?: { total_egp: number; unpaid_egp?: number; by_category: { category: string; total_egp: number }[] } | null;
  net_profit_egp?: number | null;
  /** The clinic picker's choices; empty for a doctor with one clinic. */
  places?: { id: string; name_ar: string; name_en: string | null }[];
  insurers?: { received_egp: number; by_insurer: { name: string; received_egp: number }[] } | null;
}

/** Today on the clinic's (Cairo) calendar, as YYYY-MM-DD. */
function cairoToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
function shift(day: string, days: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

type Preset = 'thisMonth' | 'lastMonth' | 'last7' | 'thisYear';

function presetRange(preset: Preset): { from: string; to: string } {
  const today = cairoToday();
  if (preset === 'last7') return { from: shift(today, -6), to: today };
  if (preset === 'thisYear') return { from: `${today.slice(0, 4)}-01-01`, to: today };
  const monthStart = `${today.slice(0, 8)}01`;
  if (preset === 'thisMonth') return { from: monthStart, to: today };
  const lastEnd = shift(monthStart, -1);
  return { from: `${lastEnd.slice(0, 8)}01`, to: lastEnd };
}

export default function DoctorReports({ lang }: { lang: Lang }) {
  const isRtl = lang === 'ar';
  const t = (k: keyof typeof T) => T[k][lang];
  const numLocale = lang === 'ar' ? 'ar-EG' : 'en-US';
  const n = (v: number) => v.toLocaleString(numLocale, { maximumFractionDigits: 2 });
  const pct = (v: number | null) => (v === null ? '—' : `${n(Math.round(v * 100))}%`);
  const money = (v: number) => `${n(v)} ${t('egp')}`;

  const [preset, setPreset] = useState<Preset | null>('thisMonth');
  const [range, setRange] = useState(() => presetRange('thisMonth'));
  const [draft, setDraft] = useState(range);
  const [report, setReport] = useState<Report | null>(null);
  const [place, setPlace] = useState('');
  const [places, setPlaces] = useState<NonNullable<Report['places']>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(
    async (r: { from: string; to: string }) => {
      setLoading(true);
      setError('');
      try {
        const res = await fetch(`/api/doctor/reports?from=${r.from}&to=${r.to}&locale=${lang}${place ? `&location=${encodeURIComponent(place)}` : ''}`);
        const data = await res.json();
        if (!res.ok) {
          setError(data.error ?? T.loadFailed[lang]);
          setReport(null);
          return;
        }
        setReport(data as Report);
        setPlaces((data as Report).places ?? []);
      } catch {
        setError(T.loadFailed[lang]);
        setReport(null);
      } finally {
        setLoading(false);
      }
    },
    [lang, place]
  );

  useEffect(() => {
    void load(range);
  }, [load, range]);

  const pick = (p: Preset) => {
    const r = presetRange(p);
    setPreset(p);
    setDraft(r);
    setRange(r);
  };

  // Longer than two months reads better month by month.
  const monthly = useMemo(() => {
    if (!report) return false;
    return (Date.parse(`${report.to}T00:00:00Z`) - Date.parse(`${report.from}T00:00:00Z`)) / 86400000 > 62;
  }, [report]);

  const rows = useMemo(() => {
    if (!report) return [];
    if (!monthly) return report.by_day.map((d) => ({ key: d.date, ...d }));
    const months = new Map<string, { key: string; seen: number; billed_egp: number; collected_egp: number }>();
    for (const d of report.by_day) {
      const key = d.date.slice(0, 7);
      const m = months.get(key) ?? { key, seen: 0, billed_egp: 0, collected_egp: 0 };
      m.seen += d.seen;
      m.billed_egp += d.billed_egp;
      m.collected_egp += d.collected_egp;
      months.set(key, m);
    }
    return [...months.values()];
  }, [report, monthly]);

  const peak = Math.max(1, ...rows.map((r) => Math.max(r.billed_egp, r.collected_egp)));

  const label = (key: string) =>
    monthly
      ? new Date(`${key}-01T00:00:00Z`).toLocaleDateString(numLocale, { timeZone: 'UTC', month: 'long', year: 'numeric' })
      : new Date(`${key}T00:00:00Z`).toLocaleDateString(numLocale, { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });

  const isEmpty =
    !!report &&
    report.visits.seen === 0 &&
    report.appointments.total === 0 &&
    report.income.invoices === 0 &&
    report.income.collected_egp === 0 &&
    (report.expenses?.total_egp ?? 0) === 0 &&
    (report.insurers?.received_egp ?? 0) === 0;

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="space-y-6 font-cairo">
      <div className="relative overflow-hidden rounded-3xl bg-brand-gradient p-5 sm:p-6 text-white shadow-raised before:pointer-events-none before:absolute before:-top-16 before:end-[-3rem] before:h-48 before:w-48 before:rounded-full before:bg-white/10 before:content-[''] mb-2">
        <h1 className="flex items-center gap-2 text-2xl font-bold text-white"><span aria-hidden>📊</span>{t('title')}</h1>
        <p className="mt-1 text-sm text-white/85">{t('subtitle')}</p>
      </div>

      {places.length > 1 && (
        <div className="mt-5 space-y-2">
          <label className="flex flex-wrap items-center gap-2 text-sm font-medium text-gray-700">
            📍 {t('clinic')}
            <select
              value={place}
              onChange={(e) => setPlace(e.target.value)}
              className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900"
            >
              <option value="">{t('allClinics')}</option>
              {places.map((p) => (
                <option key={p.id} value={p.id}>
                  {lang === 'en' ? p.name_en || p.name_ar : p.name_ar}
                </option>
              ))}
            </select>
          </label>
          {place && <p className="text-xs text-gray-500">{t('clinicNote')}</p>}
        </div>
      )}

      <div className="mt-5 flex flex-wrap items-end gap-2">
        {(['thisMonth', 'lastMonth', 'last7', 'thisYear'] as Preset[]).map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => pick(p)}
            className={`px-3 py-2 rounded-lg text-sm font-medium border transition-colors ${
              preset === p ? 'bg-teal-600 text-white border-teal-600' : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
            }`}
          >
            {t(p)}
          </button>
        ))}
        <form
          className="flex flex-wrap items-end gap-2 ms-auto"
          onSubmit={(e) => {
            e.preventDefault();
            if (!draft.from || !draft.to || draft.from > draft.to) return;
            setPreset(null);
            setRange(draft);
          }}
        >
          <label className="text-xs text-gray-500">
            {t('from')}
            <input
              type="date"
              value={draft.from}
              max={draft.to}
              onChange={(e) => setDraft((d) => ({ ...d, from: e.target.value }))}
              className="block mt-1 rounded-lg border border-gray-300 px-2 py-1.5 text-sm text-gray-900"
            />
          </label>
          <label className="text-xs text-gray-500">
            {t('to')}
            <input
              type="date"
              value={draft.to}
              min={draft.from}
              onChange={(e) => setDraft((d) => ({ ...d, to: e.target.value }))}
              className="block mt-1 rounded-lg border border-gray-300 px-2 py-1.5 text-sm text-gray-900"
            />
          </label>
          <button type="submit" className="px-4 py-2 rounded-lg text-sm font-medium bg-navy text-white hover:bg-[#14253b]">
            {t('show')}
          </button>
        </form>
      </div>

      {error && <div className="mt-5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm px-4 py-3">{error}</div>}
      {loading && !report && <p className="mt-8 text-sm text-gray-500">{t('loading')}</p>}

      {report && !report.has_profile && (
        <div className="mt-6 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-sm px-4 py-3">{t('noProfile')}</div>
      )}

      {report && report.has_profile && (
        <div className={loading ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
          <div className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Card label={t('seen')} value={n(report.visits.seen)} hint={`${n(report.visits.walk_ins)} ${t('walkIns')}`} />
            <Card
              label={t('noShowRate')}
              value={pct(report.appointments.no_show_rate)}
              hint={`${n(report.appointments.no_show)} ${t('noShowOf')} ${n(report.appointments.completed + report.appointments.no_show)} ${t('appointments')}`}
              tone={report.appointments.no_show_rate !== null && report.appointments.no_show_rate >= 0.2 ? 'warn' : undefined}
            />
            <Card label={t('collected')} value={money(report.income.collected_egp)} hint={`${t('billed')}: ${money(report.income.billed_egp)}`} tone="good" />
            <Card
              label={t('outstanding')}
              value={money(report.income.outstanding_egp)}
              hint={`${n(report.income.invoices)} ${t('invoices')}`}
              tone={report.income.outstanding_egp > 0 ? 'warn' : undefined}
            />
          </div>
          {report.expenses && report.net_profit_egp != null && (
            <div className="mt-3 grid grid-cols-2 gap-3">
              <Card
                label={t('spent')}
                value={money(report.expenses.total_egp)}
                hint={
                  report.expenses.total_egp === 0
                    ? t('noExpenses')
                    : (report.expenses.unpaid_egp ?? 0) > 0
                      ? `${t('unpaidPart')}: ${money(report.expenses.unpaid_egp ?? 0)}`
                      : undefined
                }
                action={{ href: `/${lang}/doctor/expenses`, label: t('addExpenses') }}
              />
              <Card
                label={report.net_profit_egp < 0 ? t('netLoss') : t('netProfit')}
                value={money(Math.abs(report.net_profit_egp))}
                hint={t('profitHint')}
                tone={report.net_profit_egp < 0 ? 'bad' : 'good'}
              />
            </div>
          )}
          <div className="mt-3 grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Card
              label={t('insurance')}
              value={money(report.income.insurance_egp)}
              hint={
                report.insurers && report.insurers.received_egp > 0
                  ? `${money(report.insurers.received_egp)} ${t('insReceived')}`
                  : `${pct(report.income.insurance_share)} ${t('insShare')}`
              }
              action={report.insurers ? { href: `/${lang}/doctor/insurance`, label: t('insLink') } : undefined}
              small
            />
            <Card label={t('discounts')} value={money(report.income.discount_egp)} small />
            <Card
              label={t('avgWait')}
              value={report.visits.avg_wait_minutes === null ? '—' : `${n(report.visits.avg_wait_minutes)} ${t('minutes')}`}
              small
            />
            <Card label={t('cancelled')} value={n(report.appointments.cancelled)} small />
          </div>

          {isEmpty ? (
            <p className="mt-8 text-center text-sm text-gray-500 bg-white rounded-xl border border-gray-100 py-10">{t('empty')}</p>
          ) : (
            <>
              <section className="mt-6 bg-white rounded-2xl overflow-hidden shadow-card">
                <h2 className="px-4 py-3 text-sm font-semibold text-navy border-b border-gray-100">{monthly ? t('byMonth') : t('byDay')}</h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-amber-50/70 text-amber-900/70 text-xs">
                      <tr>
                        <th className="px-4 py-2 text-start font-medium">{monthly ? t('month') : t('date')}</th>
                        <th className="px-4 py-2 text-start font-medium">{t('seen')}</th>
                        <th className="px-4 py-2 text-start font-medium">{t('billed')}</th>
                        <th className="px-4 py-2 text-start font-medium">{t('collected')}</th>
                        <th className="px-4 py-2 w-1/3" aria-hidden="true" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {rows.map((r) => (
                        <tr key={r.key}>
                          <td className="px-4 py-2 whitespace-nowrap text-gray-900">{label(r.key)}</td>
                          <td className="px-4 py-2 text-gray-700">{n(r.seen)}</td>
                          <td className="px-4 py-2 text-gray-700 whitespace-nowrap">{money(r.billed_egp)}</td>
                          <td className="px-4 py-2 text-gray-900 font-medium whitespace-nowrap">{money(r.collected_egp)}</td>
                          <td className="px-4 py-2" aria-hidden="true">
                            <div className="h-2 rounded-full bg-gray-100 mb-1">
                              <div className="h-2 rounded-full bg-amber-200" style={{ width: `${(r.billed_egp / peak) * 100}%` }} />
                            </div>
                            <div className="h-2 rounded-full bg-gray-100">
                              <div className="h-2 rounded-full bg-gradient-to-r from-teal-600 to-teal-400" style={{ width: `${(r.collected_egp / peak) * 100}%` }} />
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="px-4 py-2 text-xs text-gray-400 border-t border-gray-100">{t('note')}</p>
              </section>

              <div className="mt-6 grid md:grid-cols-2 gap-4">
                {report.by_visit_type.length > 0 && (
                  <section className="bg-white rounded-2xl overflow-hidden shadow-card">
                    <h2 className="px-4 py-3 text-sm font-semibold text-navy border-b border-gray-100">{t('byType')}</h2>
                    <ul className="divide-y divide-gray-50 text-sm">
                      {report.by_visit_type.map((v) => (
                        <li key={v.name || '-'} className="px-4 py-2 flex items-center justify-between gap-3">
                          <span className="text-gray-900">
                            <bdi>{v.name || t('noType')}</bdi>
                            <span className="text-gray-400 text-xs ms-2">
                              {n(v.invoices)} {t('invoices')}
                            </span>
                          </span>
                          <span className="font-medium text-gray-900 whitespace-nowrap">{money(v.billed_egp)}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                {report.expenses && report.expenses.by_category.length > 0 && (
                  <section className="bg-white rounded-2xl overflow-hidden shadow-card">
                    <h2 className="px-4 py-3 text-sm font-semibold text-navy border-b border-gray-100">{t('bySpend')}</h2>
                    <ul className="divide-y divide-gray-50 text-sm">
                      {report.expenses.by_category.map((c) => (
                        <li key={c.category} className="px-4 py-2 flex items-center justify-between gap-3">
                          <span className="text-gray-900">{expenseCategoryLabel(c.category, lang)}</span>
                          <span className="font-medium text-gray-900 whitespace-nowrap">{money(c.total_egp)}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                {report.insurers && report.insurers.by_insurer.length > 0 && (
                  <section className="bg-white rounded-2xl overflow-hidden shadow-card">
                    <h2 className="px-4 py-3 text-sm font-semibold text-navy border-b border-gray-100">{t('byInsurer')}</h2>
                    <ul className="divide-y divide-gray-50 text-sm">
                      {report.insurers.by_insurer.map((i) => (
                        <li key={i.name} className="px-4 py-2 flex items-center justify-between gap-3">
                          <bdi className="text-gray-900">{i.name}</bdi>
                          <span className="font-medium text-gray-900 whitespace-nowrap">{money(i.received_egp)}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                {report.by_method.length > 0 && (
                  <section className="bg-white rounded-2xl overflow-hidden shadow-card">
                    <h2 className="px-4 py-3 text-sm font-semibold text-navy border-b border-gray-100">{t('byMethod')}</h2>
                    <ul className="divide-y divide-gray-50 text-sm">
                      {report.by_method.map((m) => (
                        <li key={m.method} className="px-4 py-2 flex items-center justify-between gap-3">
                          <span className="text-gray-900">{METHODS[m.method]?.[lang] ?? m.method}</span>
                          <span className="font-medium text-gray-900 whitespace-nowrap">{money(m.collected_egp)}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </div>
            </>
          )}
        </div>
      )}

      <ReportDetails lang={lang} from={range.from} to={range.to} place={place} />
    </div>
  );
}

function Card({
  label,
  value,
  hint,
  tone,
  small,
  action,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: 'good' | 'warn' | 'bad';
  small?: boolean;
  action?: { href: string; label: string };
}) {
  const color =
    tone === 'good' ? 'text-teal-600' : tone === 'warn' ? 'text-amber-600' : tone === 'bad' ? 'text-rose-600' : 'text-navy';
  const bar = tone === 'good' ? 'bg-teal-400' : tone === 'warn' ? 'bg-amber-400' : tone === 'bad' ? 'bg-rose-400' : 'bg-amber-300';
  return (
    <div className="relative overflow-hidden bg-white rounded-2xl p-4 shadow-card">
      <span aria-hidden className={`absolute inset-x-0 top-0 h-1 ${bar}`} />
      <p className="text-xs text-gray-500">{label}</p>
      <p className={`mt-1 font-bold ${small ? 'text-lg' : 'text-2xl'} ${color}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-gray-400">{hint}</p>}
      {action && (
        <Link href={action.href} className="mt-1 inline-block text-xs font-medium text-teal-700 hover:text-teal-800">
          {action.label} ←
        </Link>
      )}
    </div>
  );
}
