'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import type { Lang } from '@triaji/shared/i18n';
import { EXPENSE_CATEGORIES, EXPENSE_STATUSES, expenseCategoryLabel, type ExpenseStatus } from '@/lib/doctor/expenses';
import { ExpenseBudgets, ExpenseRecurring, ExpenseVendors, type VendorOption } from './ExpenseExtras';
import { useDoctorView } from './DoctorViewContext';
import ChoiceInput from './ChoiceInput';

/**
 * What the practice spends (migrations 086–087), in four tabs:
 * expenses (with paid / part-paid / unpaid and a printable view), suppliers
 * and what is owed to each, recurring expenses, and monthly budgets.
 * The reports page subtracts expenses from what was collected.
 */

const T = {
  title: { ar: 'المصروفات', en: 'Expenses' },
  subtitle: {
    ar: 'سجّل اللي العيادة بتصرفه — إيجار، رواتب، مستلزمات — عشان التقارير تحسب صافي الربح.',
    en: 'Record what the practice spends, such as rent, salaries and supplies, so reports can show net profit.',
  },
  tabExpenses: { ar: 'المصروفات', en: 'Expenses' },
  tabVendors: { ar: 'الموردون', en: 'Suppliers' },
  tabRecurring: { ar: 'المتكررة', en: 'Recurring' },
  tabBudgets: { ar: 'الميزانيات', en: 'Budgets' },
  thisMonth: { ar: 'الشهر ده', en: 'This month' },
  lastMonth: { ar: 'الشهر اللي فات', en: 'Last month' },
  thisYear: { ar: 'السنة دي', en: 'This year' },
  from: { ar: 'من', en: 'From' },
  to: { ar: 'إلى', en: 'To' },
  show: { ar: 'عرض', en: 'Show' },
  allCategories: { ar: 'كل الفئات', en: 'All categories' },
  allStatuses: { ar: 'كل الحالات', en: 'Any status' },
  allVendors: { ar: 'كل الموردين', en: 'All suppliers' },
  noVendor: { ar: 'بدون مورّد', en: 'No supplier' },
  total: { ar: 'إجمالي المصروفات', en: 'Total' },
  paidSum: { ar: 'المدفوع', en: 'Paid' },
  remaining: { ar: 'المتبقي', en: 'Still to pay' },
  biggest: { ar: 'أكبر فئة', en: 'Largest category' },
  add: { ar: 'مصروف جديد', en: 'New expense' },
  edit: { ar: 'تعديل المصروف', en: 'Edit expense' },
  what: { ar: 'المصروف على إيه؟', en: 'What was it for?' },
  whatHint: { ar: 'مثلاً: إيجار شهر ديسمبر', en: 'e.g. December rent' },
  amount: { ar: 'المبلغ (ج.م)', en: 'Amount (EGP)' },
  amountCol: { ar: 'المبلغ', en: 'Amount' },
  date: { ar: 'التاريخ', en: 'Date' },
  category: { ar: 'الفئة', en: 'Category' },
  vendor: { ar: 'المورّد', en: 'Supplier' },
  status: { ar: 'الحالة', en: 'Status' },
  payment: { ar: 'الدفع', en: 'Payment' },
  paid: { ar: 'مدفوع', en: 'Paid' },
  partial: { ar: 'مدفوع جزئياً', en: 'Part-paid' },
  unpaid: { ar: 'غير مدفوع', en: 'Unpaid' },
  paidAmount: { ar: 'المدفوع منه (ج.م)', en: 'Paid so far (EGP)' },
  markPaid: { ar: 'تم الدفع', en: 'Mark paid' },
  paidTo: { ar: 'مدفوع إلى (اختياري)', en: 'Paid to (optional)' },
  notes: { ar: 'ملاحظات (اختياري)', en: 'Notes (optional)' },
  save: { ar: 'حفظ', en: 'Save' },
  saving: { ar: 'جارٍ الحفظ…', en: 'Saving…' },
  cancel: { ar: 'إلغاء', en: 'Cancel' },
  remove: { ar: 'حذف', en: 'Delete' },
  change: { ar: 'تعديل', en: 'Edit' },
  confirmRemove: { ar: 'تحذف المصروف ده؟', en: 'Delete this expense?' },
  expense: { ar: 'المصروف', en: 'Expense' },
  byCategory: { ar: 'حسب الفئة', en: 'By category' },
  download: { ar: 'تنزيل كجدول (CSV)', en: 'Download as a sheet (CSV)' },
  print: { ar: 'طباعة / حفظ PDF', en: 'Print / save as PDF' },
  profit: { ar: 'صافي الربح في التقارير', en: 'Net profit is in Reports' },
  recurringTag: { ar: 'متكرر', en: 'recurring' },
  generated: { ar: 'اتسجّل تلقائياً من المصروفات المتكررة:', en: 'Added automatically from recurring expenses:' },
  empty: { ar: 'مفيش مصروفات متسجّلة في الفترة دي.', en: 'No expenses recorded in this period.' },
  notReady: { ar: 'المصروفات لسه مش متفعّلة على السيرفر.', en: 'Expenses are not switched on yet.' },
  noProfile: { ar: 'حسابك لسه مش مربوط بملف طبيب.', en: 'Your account is not linked to a doctor profile yet.' },
  failed: { ar: 'حدث خطأ، حاول تاني', en: 'Something went wrong, please try again' },
  loading: { ar: 'جاري التحميل…', en: 'Loading…' },
  egp: { ar: 'ج.م', en: 'EGP' },
  period: { ar: 'الفترة', en: 'Period' },
};

type Tab = 'expenses' | 'vendors' | 'recurring' | 'budgets';

interface Expense {
  id: string;
  expense_date: string;
  title: string;
  category: string;
  amount_egp: number;
  paid_egp: number;
  remaining_egp: number;
  status: ExpenseStatus;
  vendor_id: string | null;
  vendor_name: string | null;
  recurring: boolean;
  paid_to: string | null;
  notes: string | null;
}

interface Listing {
  from: string;
  to: string;
  available: boolean;
  has_profile: boolean;
  generated: number;
  items: Expense[];
  total_egp: number;
  paid_egp: number;
  remaining_egp: number;
  by_category: { category: string; total_egp: number }[];
}

export function cairoToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
function shift(day: string, days: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

type Preset = 'thisMonth' | 'lastMonth' | 'thisYear';
function presetRange(preset: Preset): { from: string; to: string } {
  const today = cairoToday();
  if (preset === 'thisYear') return { from: `${today.slice(0, 4)}-01-01`, to: today };
  const monthStart = `${today.slice(0, 8)}01`;
  if (preset === 'thisMonth') return { from: monthStart, to: today };
  const lastEnd = shift(monthStart, -1);
  return { from: `${lastEnd.slice(0, 8)}01`, to: lastEnd };
}

export default function DoctorExpenses({ lang }: { lang: Lang }) {
  const isRtl = lang === 'ar';
  const t = (k: keyof typeof T) => T[k][lang];
  const [tab, setTab] = useState<Tab>('expenses');
  const [vendors, setVendors] = useState<VendorOption[]>([]);

  const loadVendors = useCallback(async () => {
    try {
      const res = await fetch(`/api/doctor/expense-vendors?locale=${lang}`, { cache: 'no-store' });
      if (!res.ok) return;
      const json = (await res.json()) as { vendors?: VendorOption[] };
      setVendors((json.vendors ?? []).map((v) => ({ id: v.id, name: v.name })));
    } catch {
      // Expenses still work without the supplier list.
    }
  }, [lang]);

  useEffect(() => {
    loadVendors();
  }, [loadVendors]);

  const tabs: [Tab, string][] = [
    ['expenses', t('tabExpenses')],
    ['vendors', t('tabVendors')],
    ['recurring', t('tabRecurring')],
    ['budgets', t('tabBudgets')],
  ];

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="space-y-6 font-cairo">
      <div className="relative overflow-hidden rounded-3xl bg-brand-gradient p-5 sm:p-6 text-white shadow-raised before:pointer-events-none before:absolute before:-top-16 before:end-[-3rem] before:h-48 before:w-48 before:rounded-full before:bg-white/10 before:content-[''] mb-2">
        <h1 className="flex items-center gap-2 text-2xl font-bold text-white"><span aria-hidden>💸</span>{t('title')}</h1>
        <p className="mt-1 text-sm text-white/85">{t('subtitle')}</p>
      </div>

      <div className="mt-5 flex gap-1 border-b border-gray-200 overflow-x-auto" role="tablist">
        {tabs.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`px-4 py-2.5 text-sm font-semibold border-b-2 whitespace-nowrap transition-colors ${
              tab === key ? 'border-teal-600 text-teal-600' : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'expenses' && <ExpensesTab lang={lang} vendors={vendors} />}
      {tab === 'vendors' && <ExpenseVendors lang={lang} onChanged={loadVendors} />}
      {tab === 'recurring' && <ExpenseRecurring lang={lang} vendors={vendors} />}
      {tab === 'budgets' && <ExpenseBudgets lang={lang} />}
    </div>
  );
}

type PayMode = 'paid' | 'unpaid' | 'partial';
const blank = () => ({ id: '', title: '', amount: '', date: cairoToday(), category: 'other', vendor_id: '', pay: 'paid' as PayMode, paid: '', paid_to: '', notes: '' });

function ExpensesTab({ lang, vendors }: { lang: Lang; vendors: VendorOption[] }) {
  // Assistants may record expenses but not see income or profit (Reports).
  const isAssistant = useDoctorView()?.role === 'assistant';
  const t = (k: keyof typeof T) => T[k][lang];
  const numLocale = lang === 'ar' ? 'ar-EG' : 'en-US';
  const money = (v: number) => `${v.toLocaleString(numLocale, { maximumFractionDigits: 2 })} ${t('egp')}`;
  const dayLabel = (d: string) =>
    new Date(`${d}T00:00:00Z`).toLocaleDateString(numLocale, { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });

  const [preset, setPreset] = useState<Preset | null>('thisMonth');
  const [range, setRange] = useState(() => presetRange('thisMonth'));
  const [draft, setDraft] = useState(range);
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [vendor, setVendor] = useState('');
  const [data, setData] = useState<Listing | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [form, setForm] = useState<ReturnType<typeof blank> | null>(null);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const query =
    `from=${range.from}&to=${range.to}` +
    (category ? `&category=${category}` : '') +
    (status ? `&status=${status}` : '') +
    (vendor ? `&vendor=${vendor}` : '') +
    `&locale=${lang}`;

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/doctor/expenses?${query}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? T.failed[lang]);
        return;
      }
      setData(json as Listing);
    } catch {
      setError(T.failed[lang]);
    } finally {
      setLoading(false);
    }
  }, [query, lang]);

  useEffect(() => {
    load();
  }, [load]);

  async function send(url: string, method: string, body?: Record<string, unknown>): Promise<string | null> {
    try {
      const res = await fetch(url, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify({ ...body, locale: lang }) : undefined,
      });
      if (res.ok) return null;
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      return json.error ?? T.failed[lang];
    } catch {
      return T.failed[lang];
    }
  }

  async function save() {
    if (!form) return;
    setSaving(true);
    setFormError('');
    const failure = await send(form.id ? `/api/doctor/expenses/${form.id}` : '/api/doctor/expenses', form.id ? 'PATCH' : 'POST', {
      title: form.title,
      amount_egp: form.amount,
      paid_egp: form.pay === 'paid' ? form.amount : form.pay === 'unpaid' ? 0 : form.paid,
      expense_date: form.date,
      category: form.category,
      vendor_id: form.vendor_id || null,
      paid_to: form.paid_to,
      notes: form.notes,
    });
    setSaving(false);
    if (failure) {
      setFormError(failure);
      return;
    }
    setForm(null);
    load();
  }

  async function markPaid(e: Expense) {
    const failure = await send(`/api/doctor/expenses/${e.id}`, 'PATCH', { paid_egp: e.amount_egp });
    if (failure) setError(failure);
    load();
  }

  async function remove(id: string) {
    if (!window.confirm(t('confirmRemove'))) return;
    const failure = await send(`/api/doctor/expenses/${id}?locale=${lang}`, 'DELETE');
    if (failure) setError(failure);
    load();
  }

  const input = 'block w-full mt-1 rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500';
  const filter = 'block mt-1 rounded-lg border border-gray-300 px-2 py-1.5 text-sm text-gray-900 bg-white';
  const ready = !!data && data.available && data.has_profile;
  const top = data?.by_category[0];
  const badge: Record<ExpenseStatus, string> = {
    paid: 'bg-emerald-100 text-emerald-700',
    partial: 'bg-amber-100 text-amber-800',
    unpaid: 'bg-rose-100 text-rose-700',
  };

  return (
    <div className="expenses-print">
      <style>{`
        @media print {
          @page { size: A4; margin: 12mm; }
          body * { visibility: hidden !important; }
          .expenses-print, .expenses-print * { visibility: visible !important; }
          .expenses-print { position: absolute !important; inset: 0 !important; background: #fff !important; }
          .expenses-print .no-print { display: none !important; }
          .expenses-print .print-only { display: block !important; }
          .expenses-print section { box-shadow: none !important; break-inside: avoid; }
          .expenses-print .print-stack { display: block !important; }
          .expenses-print .print-stack > * + * { margin-top: 12px; }
        }
      `}</style>

      <div className="print-only hidden">
        <h2 className="text-xl font-bold text-navy">{t('title')}</h2>
        <p className="text-sm text-gray-600">
          {t('period')}: {dayLabel(range.from)} — {dayLabel(range.to)}
        </p>
      </div>

      <div className="no-print mt-5 flex flex-wrap items-end gap-2">
        {(['thisMonth', 'lastMonth', 'thisYear'] as Preset[]).map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => {
              const r = presetRange(p);
              setPreset(p);
              setRange(r);
              setDraft(r);
            }}
            className={`px-3 py-2 rounded-lg text-sm font-medium border transition-colors ${
              preset === p ? 'bg-teal-600 text-white border-teal-600' : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
            }`}
          >
            {t(p)}
          </button>
        ))}
        {ready && (
          <button
            type="button"
            onClick={() => {
              setFormError('');
              setForm(blank());
            }}
            className="ms-auto px-4 py-2 rounded-lg text-sm font-semibold bg-teal-600 text-white hover:bg-[#0a6363]"
          >
            + {t('add')}
          </button>
        )}
      </div>

      <form
        className="no-print mt-3 flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!draft.from || !draft.to || draft.from > draft.to) return;
          setPreset(null);
          setRange(draft);
        }}
      >
        <label className="text-xs text-gray-500">
          {t('from')}
          <input type="date" value={draft.from} max={draft.to} onChange={(e) => setDraft((d) => ({ ...d, from: e.target.value }))} className={filter} />
        </label>
        <label className="text-xs text-gray-500">
          {t('to')}
          <input type="date" value={draft.to} min={draft.from} onChange={(e) => setDraft((d) => ({ ...d, to: e.target.value }))} className={filter} />
        </label>
        <button type="submit" className="px-4 py-2 rounded-lg text-sm font-medium bg-navy text-white hover:bg-[#14253b]">
          {t('show')}
        </button>
        <label className="text-xs text-gray-500">
          {t('category')}
          <select value={category} onChange={(e) => setCategory(e.target.value)} className={filter}>
            <option value="">{t('allCategories')}</option>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c.key} value={c.key}>
                {c.icon} {c[lang]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-gray-500">
          {t('status')}
          <select value={status} onChange={(e) => setStatus(e.target.value)} className={filter}>
            <option value="">{t('allStatuses')}</option>
            {EXPENSE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {t(s)}
              </option>
            ))}
          </select>
        </label>
        {vendors.length > 0 && (
          <label className="text-xs text-gray-500">
            {t('vendor')}
            <select value={vendor} onChange={(e) => setVendor(e.target.value)} className={filter}>
              <option value="">{t('allVendors')}</option>
              {vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </form>

      {error && <div className="no-print mt-5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm px-4 py-3">{error}</div>}
      {loading && !data && <p className="mt-8 text-sm text-gray-500">{t('loading')}</p>}
      {data && !data.has_profile && <div className="mt-6 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-sm px-4 py-3">{t('noProfile')}</div>}
      {data && data.has_profile && !data.available && (
        <div className="mt-6 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-sm px-4 py-3">{t('notReady')}</div>
      )}

      {ready && data && (
        <div className={loading ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
          {data.generated > 0 && (
            <div className="no-print mt-5 rounded-lg bg-teal-50 border border-teal-200 text-teal-800 text-sm px-4 py-3">
              {t('generated')} {data.generated.toLocaleString(numLocale)}
            </div>
          )}

          <div className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Stat label={t('total')} value={money(data.total_egp)} strong />
            <Stat label={t('paidSum')} value={money(data.paid_egp)} tone="good" />
            <Stat label={t('remaining')} value={money(data.remaining_egp)} tone={data.remaining_egp > 0 ? 'warn' : undefined} />
            <Stat label={t('biggest')} value={top ? expenseCategoryLabel(top.category, lang) : '—'} hint={top ? money(top.total_egp) : undefined} />
          </div>

          <div className="no-print mt-3 flex flex-wrap items-center gap-4 text-sm">
            <button type="button" onClick={() => window.print()} className="font-medium text-teal-700 hover:text-teal-800">
              🖨 {t('print')}
            </button>
            <a href={`/api/doctor/expenses?${query}&format=csv`} className="font-medium text-teal-700 hover:text-teal-800">
              ⬇ {t('download')}
            </a>
            {!isAssistant && (
              <Link href={`/${lang}/doctor/reports`} className="font-medium text-teal-700 hover:text-teal-800">
                📊 {t('profit')}
              </Link>
            )}
          </div>

          {data.items.length === 0 ? (
            <p className="mt-6 text-center text-sm text-gray-500 bg-white rounded-xl border border-gray-100 py-10">{t('empty')}</p>
          ) : (
            <div className="print-stack mt-6 grid grid-cols-1 gap-4 items-start">
              <section className="bg-white rounded-2xl overflow-hidden shadow-card">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 text-gray-500 text-xs">
                      <tr>
                        <th className="px-4 py-2 text-start font-medium">{t('date')}</th>
                        <th className="px-4 py-2 text-start font-medium">{t('expense')}</th>
                        <th className="px-4 py-2 text-start font-medium">{t('amountCol')}</th>
                        <th className="px-4 py-2 text-start font-medium">{t('status')}</th>
                        <th className="px-4 py-2 no-print" aria-hidden="true" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {data.items.map((e) => (
                        <tr key={e.id}>
                          <td className="px-4 py-2 text-gray-600 whitespace-nowrap">{dayLabel(e.expense_date)}</td>
                          <td className="px-4 py-2 text-gray-900">
                            {e.title}
                            {e.recurring && <span className="ms-2 text-[10px] rounded-full bg-gray-100 text-gray-500 px-1.5 py-0.5">🔁 {t('recurringTag')}</span>}
                            <span className="block text-xs text-gray-400">
                              {[expenseCategoryLabel(e.category, lang), e.vendor_name, e.paid_to, e.notes].filter(Boolean).join(' · ')}
                            </span>
                          </td>
                          <td className="px-4 py-2 font-medium text-gray-900 whitespace-nowrap">{money(e.amount_egp)}</td>
                          <td className="px-4 py-2 whitespace-nowrap">
                            <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${badge[e.status]}`}>{t(e.status)}</span>
                            {e.status !== 'paid' && (
                              <span className="block mt-0.5 text-xs text-gray-400">
                                {t('remaining')}: {money(e.remaining_egp)}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-2 whitespace-nowrap text-end no-print">
                            {e.status !== 'paid' && (
                              <button type="button" onClick={() => markPaid(e)} className="text-xs font-semibold text-emerald-700 hover:text-emerald-800">
                                ✓ {t('markPaid')}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setFormError('');
                                setForm({
                                  id: e.id,
                                  title: e.title,
                                  amount: String(e.amount_egp),
                                  date: e.expense_date,
                                  category: e.category,
                                  vendor_id: e.vendor_id ?? '',
                                  pay: e.status,
                                  paid: String(e.paid_egp),
                                  paid_to: e.paid_to ?? '',
                                  notes: e.notes ?? '',
                                });
                              }}
                              className="ms-3 text-xs font-medium text-teal-700 hover:text-teal-800"
                            >
                              {t('change')}
                            </button>
                            <button type="button" onClick={() => remove(e.id)} className="ms-3 text-xs font-medium text-rose-600 hover:text-rose-700">
                              {t('remove')}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="bg-white rounded-2xl overflow-hidden shadow-card">
                <h2 className="px-4 py-3 text-sm font-semibold text-navy border-b border-gray-100">{t('byCategory')}</h2>
                <ul className="divide-y divide-gray-50 text-sm">
                  {data.by_category.map((c) => (
                    <li key={c.category} className="px-4 py-2">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-gray-900">{expenseCategoryLabel(c.category, lang)}</span>
                        <span className="font-medium text-gray-900 whitespace-nowrap">{money(c.total_egp)}</span>
                      </div>
                      <div className="mt-1 h-2 rounded-full bg-coral-50">
                        <div className="h-2 rounded-full bg-gradient-to-r from-coral-600 to-coral-400" style={{ width: `${data.total_egp > 0 ? (c.total_egp / data.total_egp) * 100 : 0}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          )}
        </div>
      )}

      {form && (
        <div className="no-print fixed inset-0 z-50 bg-teal-950/40 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => !saving && setForm(null)}>
          <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl p-5 space-y-3 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-bold text-navy">{form.id ? t('edit') : t('add')}</h2>
            {formError && <div className="rounded-lg bg-rose-50 text-rose-700 text-sm px-3 py-2">{formError}</div>}
            <label className="block text-xs text-gray-600">
              {t('what')}
              <ChoiceInput kind="expense" side={lang} lang={lang} value={form.title} maxLength={160} placeholder={t('whatHint')} onChange={(v) => setForm({ ...form, title: v })} className={input} autoFocus />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs text-gray-600">
                {t('amount')}
                <input type="number" min={0} step="0.01" inputMode="decimal" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className={input} />
              </label>
              <label className="block text-xs text-gray-600">
                {t('date')}
                <input type="date" value={form.date} max={cairoToday()} onChange={(e) => setForm({ ...form, date: e.target.value })} className={input} />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs text-gray-600">
                {t('category')}
                <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={input}>
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.icon} {c[lang]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs text-gray-600">
                {t('vendor')}
                <select value={form.vendor_id} onChange={(e) => setForm({ ...form, vendor_id: e.target.value })} className={input}>
                  <option value="">{t('noVendor')}</option>
                  {vendors.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs text-gray-600">
                {t('payment')}
                <select value={form.pay} onChange={(e) => setForm({ ...form, pay: e.target.value as PayMode })} className={input}>
                  <option value="paid">{t('paid')}</option>
                  <option value="partial">{t('partial')}</option>
                  <option value="unpaid">{t('unpaid')}</option>
                </select>
              </label>
              {form.pay === 'partial' && (
                <label className="block text-xs text-gray-600">
                  {t('paidAmount')}
                  <input type="number" min={0} step="0.01" inputMode="decimal" value={form.paid} onChange={(e) => setForm({ ...form, paid: e.target.value })} className={input} />
                </label>
              )}
            </div>
            <label className="block text-xs text-gray-600">
              {t('paidTo')}
              <input value={form.paid_to} maxLength={120} onChange={(e) => setForm({ ...form, paid_to: e.target.value })} className={input} />
            </label>
            <label className="block text-xs text-gray-600">
              {t('notes')}
              <textarea value={form.notes} maxLength={500} rows={2} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={input} />
            </label>
            <div className="flex gap-2 pt-2">
              <button type="button" onClick={save} disabled={saving} className="flex-1 px-4 py-2.5 rounded-lg text-sm font-semibold bg-teal-600 text-white hover:bg-[#0a6363] disabled:opacity-50">
                {saving ? t('saving') : t('save')}
              </button>
              <button type="button" onClick={() => setForm(null)} disabled={saving} className="px-4 py-2.5 rounded-lg text-sm font-medium border border-gray-300 text-gray-700 hover:bg-gray-50">
                {t('cancel')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, hint, strong, tone }: { label: string; value: string; hint?: string; strong?: boolean; tone?: 'good' | 'warn' }) {
  const color = tone === 'good' ? 'text-teal-600' : tone === 'warn' ? 'text-amber-600' : 'text-navy';
  const bar = tone === 'good' ? 'bg-teal-400' : tone === 'warn' ? 'bg-amber-400' : 'bg-coral-300';
  return (
    <div className="relative overflow-hidden bg-white rounded-2xl p-4 shadow-card">
      <span aria-hidden className={`absolute inset-x-0 top-0 h-1 ${bar}`} />
      <p className="text-xs text-gray-500">{label}</p>
      <p className={`mt-1 font-bold ${strong ? 'text-2xl' : 'text-lg'} ${color}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-gray-400">{hint}</p>}
    </div>
  );
}
