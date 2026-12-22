'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Lang } from '@triaji/shared/i18n';

/**
 * The row-by-row reports under التقارير (GET /api/doctor/reports/details):
 * "زيارة بزيارة" — every invoice in the range with due / collected / insurance,
 * and "التحصيلات" — every patient payment with who took it, totalled per
 * person. Both download as CSV. Uses the report page's own date range.
 */

interface VisitRow {
  id: string;
  invoice_date: string;
  invoice_number: string;
  patient_name: string | null;
  visit_type: string | null;
  status: string;
  billed_egp: number;
  due_egp: number;
  collected_egp: number;
  remaining_egp: number;
  insurance_egp: number;
  insurer: string | null;
  /** Set only when the doctor has several clinics. */
  clinic?: string | null;
}

interface VisitsResponse {
  rows: VisitRow[];
  totals: { count: number; billed_egp: number; due_egp: number; collected_egp: number; remaining_egp: number; insurance_egp: number } | null;
  insurers?: { id: string; name: string }[];
}

interface PaymentRow {
  id: string;
  payment_date: string;
  amount_egp: number;
  method: string;
  collected_by: string | null;
  patient_name: string | null;
  invoice_number: string | null;
  clinic?: string | null;
}

interface CollectionsResponse {
  rows: PaymentRow[];
  by_collector: { name: string | null; count: number; total_egp: number }[];
}

const T = {
  visits: { ar: 'زيارة بزيارة', en: 'Visit by visit' },
  collections: { ar: 'التحصيلات', en: 'Collections' },
  csv: { ar: 'تنزيل CSV', en: 'Download CSV' },
  search: { ar: 'دوّر باسم المريض أو رقم الفاتورة', en: 'Search patient or invoice number' },
  anyStatus: { ar: 'كل الحالات', en: 'Any status' },
  anyInsurer: { ar: 'كل شركات التأمين', en: 'Any insurer' },
  date: { ar: 'التاريخ', en: 'Date' },
  invoice: { ar: 'الفاتورة', en: 'Invoice' },
  patient: { ar: 'المريض', en: 'Patient' },
  type: { ar: 'النوع', en: 'Type' },
  clinic: { ar: 'العيادة', en: 'Clinic' },
  status: { ar: 'الحالة', en: 'Status' },
  due: { ar: 'المطلوب', en: 'Due' },
  collected: { ar: 'المُحصّل', en: 'Collected' },
  remaining: { ar: 'الباقي', en: 'Remaining' },
  insurance: { ar: 'التأمين', en: 'Insurance' },
  total: { ar: 'الإجمالي', en: 'Total' },
  amount: { ar: 'المبلغ', en: 'Amount' },
  method: { ar: 'الطريقة', en: 'Method' },
  takenBy: { ar: 'حصّلها', en: 'Taken by' },
  notRecorded: { ar: 'مش مسجّل', en: 'Not recorded' },
  payments: { ar: 'دفعة', en: 'payments' },
  empty: { ar: 'مفيش حاجة في الفترة دي.', en: 'Nothing in this period.' },
  failed: { ar: 'حصل خطأ، حاول تاني', en: 'Something went wrong, please try again' },
  egp: { ar: 'ج.م', en: 'EGP' },
  fromPatients: {
    ar: 'فلوس المرضى بس. اللي استلمته من شركات التأمين في صفحة التأمين.',
    en: 'Patient payments only. Money from insurers is on the Insurance page.',
  },
} as const;

const STATUS: Record<string, { ar: string; en: string; cls: string }> = {
  draft: { ar: 'مسودة', en: 'Draft', cls: 'bg-gray-100 text-gray-600' },
  issued: { ar: 'مستحقة', en: 'Due', cls: 'bg-amber-50 text-amber-800' },
  paid: { ar: 'مدفوعة', en: 'Paid', cls: 'bg-emerald-50 text-emerald-800' },
  cancelled: { ar: 'ملغية', en: 'Cancelled', cls: 'bg-gray-100 text-gray-500' },
};

const METHODS: Record<string, { ar: string; en: string }> = {
  cash: { ar: 'كاش', en: 'Cash' },
  card: { ar: 'فيزا', en: 'Card' },
  insurance: { ar: 'تأمين', en: 'Insurance' },
  bank_transfer: { ar: 'تحويل بنكي', en: 'Bank transfer' },
  partial_insurance: { ar: 'تأمين جزئي', en: 'Part insurance' },
};

export default function ReportDetails({ lang, from, to, place = '' }: { lang: Lang; from: string; to: string; place?: string }) {
  const t = (k: keyof typeof T) => T[k][lang];
  const numLocale = lang === 'ar' ? 'ar-EG' : 'en-US';
  const n = (v: number) => v.toLocaleString(numLocale, { maximumFractionDigits: 2 });

  const [tab, setTab] = useState<'visits' | 'collections'>('visits');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [insurer, setInsurer] = useState('');
  const [visits, setVisits] = useState<VisitsResponse | null>(null);
  const [collections, setCollections] = useState<CollectionsResponse | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setQuery(q.trim()), 350);
    return () => clearTimeout(timer);
  }, [q]);

  const params = useCallback(
    (extra: Record<string, string> = {}) => {
      const sp = new URLSearchParams({ locale: lang, from, to, kind: tab, ...extra });
      if (place) sp.set('location', place);
      if (tab === 'visits') {
        if (query) sp.set('q', query);
        if (status) sp.set('status', status);
        if (insurer) sp.set('insurer', insurer);
      }
      return sp.toString();
    },
    [lang, from, to, place, tab, query, status, insurer]
  );

  useEffect(() => {
    let alive = true;
    setError('');
    if (tab === 'visits') setVisits(null);
    else setCollections(null);
    fetch(`/api/doctor/reports/details?${params()}`, { cache: 'no-store' })
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (!alive) return;
        if (!res.ok) return setError(body.error || T.failed[lang]);
        if (tab === 'visits') setVisits(body as VisitsResponse);
        else setCollections(body as CollectionsResponse);
      })
      .catch(() => alive && setError(T.failed[lang]));
    return () => {
      alive = false;
    };
  }, [params, tab, lang]);

  const tabButton = (key: 'visits' | 'collections') => (
    <button
      type="button"
      role="tab"
      aria-selected={tab === key}
      onClick={() => setTab(key)}
      className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors ${
        tab === key ? 'bg-teal-600 text-white' : 'text-gray-700 hover:bg-gray-100'
      }`}
    >
      {t(key)}
    </button>
  );

  // One clinic picked (or only one): the column would repeat the same name.
  const visitClinics = !place && !!visits?.rows.some((r) => r.clinic);
  const paymentClinics = !place && !!collections?.rows.some((r) => r.clinic);

  const th = 'px-3 py-2 text-start font-medium whitespace-nowrap';
  const td = 'px-3 py-2 whitespace-nowrap';

  return (
    <section className="space-y-3 rounded-2xl bg-white p-4 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="tablist" className="flex gap-1 rounded-xl bg-gray-50 p-1">
          {tabButton('visits')}
          {tabButton('collections')}
        </div>
        <a
          href={`/api/doctor/reports/details?${params({ format: 'csv' })}`}
          className="rounded-xl border border-gray-200 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          ⬇ {t('csv')}
        </a>
      </div>

      {tab === 'visits' && (
        <div className="flex flex-wrap gap-2">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('search')}
            aria-label={t('search')}
            className="min-w-[14rem] flex-1 rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-sm focus:border-teal-500 focus:bg-white focus:outline-none"
          />
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            aria-label={t('status')}
            className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm"
          >
            <option value="">{t('anyStatus')}</option>
            {Object.entries(STATUS).map(([k, v]) => (
              <option key={k} value={k}>
                {v[lang]}
              </option>
            ))}
          </select>
          {(visits?.insurers?.length ?? 0) > 0 && (
            <select
              value={insurer}
              onChange={(e) => setInsurer(e.target.value)}
              aria-label={t('insurance')}
              className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm"
            >
              <option value="">{t('anyInsurer')}</option>
              {visits!.insurers!.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}

      {tab === 'visits' ? (
        visits === null ? (
          <div className="h-24 animate-pulse rounded-xl bg-gray-100" />
        ) : visits.rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-gray-400">{t('empty')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-gray-500">
                <tr>
                  <th className={th}>{t('date')}</th>
                  <th className={th}>{t('invoice')}</th>
                  <th className={th}>{t('patient')}</th>
                  <th className={th}>{t('type')}</th>
                  {visitClinics && <th className={th}>{t('clinic')}</th>}
                  <th className={th}>{t('status')}</th>
                  <th className={th}>{t('due')}</th>
                  <th className={th}>{t('collected')}</th>
                  <th className={th}>{t('remaining')}</th>
                  <th className={th}>{t('insurance')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {visits.rows.map((r) => {
                  const s = STATUS[r.status] ?? STATUS.draft!;
                  return (
                    <tr key={r.id}>
                      <td className={td} dir="ltr">{r.invoice_date}</td>
                      <td className={`${td} text-gray-500`} dir="ltr">{r.invoice_number}</td>
                      <td className="px-3 py-2 text-gray-900">{r.patient_name || '—'}</td>
                      <td className="px-3 py-2 text-gray-600">{r.visit_type || '—'}</td>
                      {visitClinics && <td className="px-3 py-2 text-gray-600">{r.clinic || '—'}</td>}
                      <td className={td}>
                        <span className={`rounded-full px-2 py-0.5 text-xs ${s.cls}`}>{s[lang]}</span>
                      </td>
                      <td className={td}>{n(r.due_egp)}</td>
                      <td className={`${td} text-teal-700`}>{n(r.collected_egp)}</td>
                      <td className={`${td} ${r.remaining_egp > 0 ? 'text-amber-700' : 'text-gray-400'}`}>{n(r.remaining_egp)}</td>
                      <td className={td}>
                        {r.insurance_egp > 0 ? (
                          <>
                            {n(r.insurance_egp)}
                            {r.insurer && <bdi className="ms-1 text-xs text-gray-500">({r.insurer})</bdi>}
                          </>
                        ) : (
                          <span className="text-gray-300">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              {visits.totals && (
                <tfoot className="bg-gray-50 font-semibold text-gray-900">
                  <tr>
                    <td className={td} colSpan={visitClinics ? 6 : 5}>
                      {t('total')} ({n(visits.totals.count)})
                    </td>
                    <td className={td}>{n(visits.totals.due_egp)}</td>
                    <td className={`${td} text-teal-700`}>{n(visits.totals.collected_egp)}</td>
                    <td className={`${td} text-amber-700`}>{n(visits.totals.remaining_egp)}</td>
                    <td className={td}>{n(visits.totals.insurance_egp)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        )
      ) : collections === null ? (
        <div className="h-24 animate-pulse rounded-xl bg-gray-100" />
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-gray-500">{t('fromPatients')}</p>
          {collections.rows.length === 0 ? (
            <p className="py-8 text-center text-sm text-gray-400">{t('empty')}</p>
          ) : (
            <>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {collections.by_collector.map((c) => (
                  <div key={c.name ?? '-'} className="rounded-xl border border-gray-100 bg-gray-50 p-3">
                    <p className="text-sm text-gray-600">{c.name ? <bdi>{c.name}</bdi> : t('notRecorded')}</p>
                    <p className="mt-1 text-lg font-bold text-navy">
                      {n(c.total_egp)} {t('egp')}
                    </p>
                    <p className="text-xs text-gray-400">
                      {n(c.count)} {t('payments')}
                    </p>
                  </div>
                ))}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 text-gray-500">
                    <tr>
                      <th className={th}>{t('date')}</th>
                      <th className={th}>{t('patient')}</th>
                      <th className={th}>{t('invoice')}</th>
                      <th className={th}>{t('amount')}</th>
                      <th className={th}>{t('method')}</th>
                      <th className={th}>{t('takenBy')}</th>
                      {paymentClinics && <th className={th}>{t('clinic')}</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {collections.rows.map((r) => (
                      <tr key={r.id}>
                        <td className={td} dir="ltr">{r.payment_date}</td>
                        <td className="px-3 py-2 text-gray-900">{r.patient_name || '—'}</td>
                        <td className={`${td} text-gray-500`} dir="ltr">{r.invoice_number || '—'}</td>
                        <td className={`${td} font-medium`}>{n(r.amount_egp)}</td>
                        <td className={td}>{METHODS[r.method]?.[lang] ?? r.method}</td>
                        <td className="px-3 py-2 text-gray-600">{r.collected_by ? <bdi>{r.collected_by}</bdi> : t('notRecorded')}</td>
                        {paymentClinics && <td className="px-3 py-2 text-gray-600">{r.clinic || '—'}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
