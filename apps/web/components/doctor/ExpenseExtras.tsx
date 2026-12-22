'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Lang } from '@triaji/shared/i18n';
import { EXPENSE_CATEGORIES, FREQUENCIES, VENDOR_KINDS, expenseCategoryLabel } from '@/lib/doctor/expenses';
import ChoiceInput from './ChoiceInput';

/**
 * The other three tabs of the expenses page (migration 087): suppliers and
 * what is owed to each, recurring expenses, and monthly budgets.
 */

export interface VendorOption {
  id: string;
  name: string;
}

const T = {
  egp: { ar: 'ج.م', en: 'EGP' },
  save: { ar: 'حفظ', en: 'Save' },
  saving: { ar: 'جارٍ الحفظ…', en: 'Saving…' },
  cancel: { ar: 'إلغاء', en: 'Cancel' },
  change: { ar: 'تعديل', en: 'Edit' },
  remove: { ar: 'حذف', en: 'Delete' },
  failed: { ar: 'حدث خطأ، حاول تاني', en: 'Something went wrong, please try again' },
  loading: { ar: 'جاري التحميل…', en: 'Loading…' },
  category: { ar: 'الفئة', en: 'Category' },
  amount: { ar: 'المبلغ (ج.م)', en: 'Amount (EGP)' },
  vendor: { ar: 'المورّد', en: 'Supplier' },
  noVendor: { ar: 'بدون مورّد', en: 'No supplier' },
  notes: { ar: 'ملاحظات (اختياري)', en: 'Notes (optional)' },

  // Suppliers
  vHint: {
    ar: 'اللي العيادة بتدفعلهم: معامل، موردين، مالك العقار… والرصيد المستحق لكل واحد.',
    en: 'Who the practice pays: labs, suppliers, the landlord… and what is still owed to each.',
  },
  vAdd: { ar: 'مورّد جديد', en: 'New supplier' },
  vEdit: { ar: 'تعديل المورّد', en: 'Edit supplier' },
  vName: { ar: 'الاسم', en: 'Name' },
  vKind: { ar: 'النوع', en: 'Type' },
  vPhone: { ar: 'الهاتف (اختياري)', en: 'Phone (optional)' },
  vEmail: { ar: 'البريد الإلكتروني (اختياري)', en: 'Email (optional)' },
  vOpening: { ar: 'رصيد افتتاحي مستحق له (ج.م)', en: 'Opening balance owed (EGP)' },
  vBilled: { ar: 'إجمالي المطلوب', en: 'Total billed' },
  vPaid: { ar: 'المدفوع', en: 'Paid' },
  vBalance: { ar: 'الرصيد المستحق', en: 'Balance owed' },
  vExpenses: { ar: 'مصروف', en: 'expenses' },
  vEmpty: { ar: 'مفيش موردين لسه.', en: 'No suppliers yet.' },
  vConfirm: { ar: 'تحذف المورّد ده؟ مصروفاته هتفضل موجودة من غير مورّد.', en: 'Delete this supplier? Their expenses stay, without a supplier.' },

  // Recurring
  rHint: {
    ar: 'مصروفات بتتكرر (إيجار، رواتب، اشتراكات). بتتسجّل تلقائياً كمصروف غير مدفوع أول ما تفتح المصروفات أو التقارير بعد ميعادها.',
    en: 'Expenses that repeat (rent, salaries, subscriptions). Each is added as an unpaid expense the first time you open expenses or reports after it falls due.',
  },
  rAdd: { ar: 'مصروف متكرر جديد', en: 'New recurring expense' },
  rEdit: { ar: 'تعديل المصروف المتكرر', en: 'Edit recurring expense' },
  rTitle: { ar: 'المصروف على إيه؟', en: 'What is it for?' },
  rFrequency: { ar: 'التكرار', en: 'Repeats' },
  rNext: { ar: 'التشغيل القادم', en: 'Next run' },
  rRunNow: { ar: 'سجّل المستحق الآن', en: 'Add what is due now' },
  rCreated: { ar: 'اتسجّل من المصروفات المستحقة:', en: 'Expenses added:' },
  rNothing: { ar: 'مفيش حاجة مستحقة دلوقتي.', en: 'Nothing is due right now.' },
  rPause: { ar: 'إيقاف', en: 'Pause' },
  rResume: { ar: 'تشغيل', en: 'Resume' },
  rPaused: { ar: 'متوقف', en: 'Paused' },
  rEmpty: { ar: 'مفيش مصروفات متكررة لسه.', en: 'No recurring expenses yet.' },
  rConfirm: { ar: 'تحذف المصروف المتكرر ده؟ اللي اتسجّل منه قبل كده هيفضل.', en: 'Delete this recurring expense? What it already added stays.' },

  // Budgets
  bHint: {
    ar: 'حد شهري للصرف في كل فئة، ثابت كل شهر. سيب الخانة فاضية لو مش عايز ميزانية للفئة دي.',
    en: 'A monthly spending limit per category, the same every month. Leave a box empty for no budget.',
  },
  bMonth: { ar: 'الشهر', en: 'Month' },
  bBudget: { ar: 'الميزانية', en: 'Budget' },
  bActual: { ar: 'الفعلي', en: 'Actual' },
  bLeft: { ar: 'الفرق', en: 'Difference' },
  bUsed: { ar: 'الاستخدام', en: 'Used' },
  bOver: { ar: 'تجاوز', en: 'over' },
  bTotal: { ar: 'الإجمالي', en: 'Total' },
  bSave: { ar: 'حفظ الميزانيات', en: 'Save budgets' },
  bSaved: { ar: 'اتحفظت', en: 'Saved' },
};

const input = 'block w-full mt-1 rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500';
const primary = 'px-4 py-2 rounded-lg text-sm font-semibold bg-teal-600 text-white hover:bg-[#0a6363] disabled:opacity-50';

function useHelpers(lang: Lang) {
  const t = (k: keyof typeof T) => T[k][lang];
  const numLocale = lang === 'ar' ? 'ar-EG' : 'en-US';
  const money = (v: number) => `${v.toLocaleString(numLocale, { maximumFractionDigits: 2 })} ${T.egp[lang]}`;
  const dayLabel = (d: string) =>
    new Date(`${d}T00:00:00Z`).toLocaleDateString(numLocale, { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
  const send = async (url: string, method: string, body?: Record<string, unknown>): Promise<{ error: string | null; json: Record<string, unknown> }> => {
    try {
      const res = await fetch(url, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify({ ...body, locale: lang }) : undefined,
      });
      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      return { error: res.ok ? null : ((json.error as string | undefined) ?? T.failed[lang]), json };
    } catch {
      return { error: T.failed[lang], json: {} };
    }
  };
  return { t, money, dayLabel, send, numLocale };
}

function cairoToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

function Modal({ title, error, saving, onSave, onClose, labels, children }: {
  title: string;
  error: string;
  saving: boolean;
  onSave: () => void;
  onClose: () => void;
  labels: { save: string; saving: string; cancel: string };
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 bg-teal-950/40 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => !saving && onClose()}>
      <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl p-5 space-y-3 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-bold text-navy">{title}</h2>
        {error && <div className="rounded-lg bg-rose-50 text-rose-700 text-sm px-3 py-2">{error}</div>}
        {children}
        <div className="flex gap-2 pt-2">
          <button type="button" onClick={onSave} disabled={saving} className={`flex-1 ${primary}`}>
            {saving ? labels.saving : labels.save}
          </button>
          <button type="button" onClick={onClose} disabled={saving} className="px-4 py-2 rounded-lg text-sm font-medium border border-gray-300 text-gray-700 hover:bg-gray-50">
            {labels.cancel}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Suppliers ──────────────────────────────────────────────────────────────

interface Vendor {
  id: string;
  name: string;
  kind: string;
  phone: string | null;
  email: string | null;
  notes: string | null;
  opening_balance_egp: number;
  expenses: number;
  billed_egp: number;
  paid_egp: number;
  balance_egp: number;
}

const blankVendor = () => ({ id: '', name: '', kind: 'supplier', phone: '', email: '', opening: '', notes: '' });

export function ExpenseVendors({ lang, onChanged }: { lang: Lang; onChanged: () => void }) {
  const { t, money, send, numLocale } = useHelpers(lang);
  const [data, setData] = useState<{ vendors: Vendor[]; totals: { billed_egp: number; paid_egp: number; balance_egp: number } } | null>(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState<ReturnType<typeof blankVendor> | null>(null);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/doctor/expense-vendors?locale=${lang}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) setError(json.error ?? T.failed[lang]);
      else setData(json);
    } catch {
      setError(T.failed[lang]);
    }
  }, [lang]);

  useEffect(() => {
    load();
  }, [load]);

  async function save() {
    if (!form) return;
    setSaving(true);
    setFormError('');
    const r = await send(form.id ? `/api/doctor/expense-vendors/${form.id}` : '/api/doctor/expense-vendors', form.id ? 'PATCH' : 'POST', {
      name: form.name,
      kind: form.kind,
      phone: form.phone,
      email: form.email,
      opening_balance_egp: form.opening,
      notes: form.notes,
    });
    setSaving(false);
    if (r.error) {
      setFormError(r.error);
      return;
    }
    setForm(null);
    load();
    onChanged();
  }

  async function remove(id: string) {
    if (!window.confirm(t('vConfirm'))) return;
    const r = await send(`/api/doctor/expense-vendors/${id}?locale=${lang}`, 'DELETE');
    if (r.error) setError(r.error);
    load();
    onChanged();
  }

  const kindLabel = (k: string) => VENDOR_KINDS.find((x) => x.key === k)?.[lang] ?? k;

  return (
    <div>
      <div className="mt-5 flex flex-wrap items-start justify-between gap-3">
        <p className="text-sm text-gray-500 max-w-xl">{t('vHint')}</p>
        <button type="button" onClick={() => { setFormError(''); setForm(blankVendor()); }} className={primary}>
          + {t('vAdd')}
        </button>
      </div>
      {error && <div className="mt-4 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm px-4 py-3">{error}</div>}
      {!data && !error && <p className="mt-8 text-sm text-gray-500">{t('loading')}</p>}

      {data && (
        <>
          <div className="mt-5 grid grid-cols-3 gap-3">
            <Tile label={t('vBilled')} value={money(data.totals.billed_egp)} />
            <Tile label={t('vPaid')} value={money(data.totals.paid_egp)} tone="good" />
            <Tile label={t('vBalance')} value={money(data.totals.balance_egp)} tone={data.totals.balance_egp > 0 ? 'warn' : undefined} />
          </div>
          {data.vendors.length === 0 ? (
            <p className="mt-6 text-center text-sm text-gray-500 bg-white rounded-xl border border-gray-100 py-10">{t('vEmpty')}</p>
          ) : (
            <section className="mt-6 bg-white rounded-2xl overflow-hidden shadow-card">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 text-gray-500 text-xs">
                    <tr>
                      <th className="px-4 py-2 text-start font-medium">{t('vName')}</th>
                      <th className="px-4 py-2 text-start font-medium">{t('vKind')}</th>
                      <th className="px-4 py-2 text-start font-medium">{t('vBilled')}</th>
                      <th className="px-4 py-2 text-start font-medium">{t('vPaid')}</th>
                      <th className="px-4 py-2 text-start font-medium">{t('vBalance')}</th>
                      <th className="px-4 py-2" aria-hidden="true" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {data.vendors.map((v) => (
                      <tr key={v.id}>
                        <td className="px-4 py-2 text-gray-900">
                          {v.name}
                          <span className="block text-xs text-gray-400">
                            {[v.phone, `${v.expenses.toLocaleString(numLocale)} ${t('vExpenses')}`].filter(Boolean).join(' · ')}
                          </span>
                        </td>
                        <td className="px-4 py-2 text-gray-600 whitespace-nowrap">{kindLabel(v.kind)}</td>
                        <td className="px-4 py-2 text-gray-900 whitespace-nowrap">{money(v.billed_egp + v.opening_balance_egp)}</td>
                        <td className="px-4 py-2 text-gray-900 whitespace-nowrap">{money(v.paid_egp)}</td>
                        <td className={`px-4 py-2 font-semibold whitespace-nowrap ${v.balance_egp > 0 ? 'text-amber-600' : 'text-gray-900'}`}>{money(v.balance_egp)}</td>
                        <td className="px-4 py-2 whitespace-nowrap text-end">
                          <button
                            type="button"
                            onClick={() => {
                              setFormError('');
                              setForm({ id: v.id, name: v.name, kind: v.kind, phone: v.phone ?? '', email: v.email ?? '', opening: v.opening_balance_egp ? String(v.opening_balance_egp) : '', notes: v.notes ?? '' });
                            }}
                            className="text-xs font-medium text-teal-700 hover:text-teal-800"
                          >
                            {t('change')}
                          </button>
                          <button type="button" onClick={() => remove(v.id)} className="ms-3 text-xs font-medium text-rose-600 hover:text-rose-700">
                            {t('remove')}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}

      {form && (
        <Modal title={form.id ? t('vEdit') : t('vAdd')} error={formError} saving={saving} onSave={save} onClose={() => setForm(null)} labels={{ save: t('save'), saving: t('saving'), cancel: t('cancel') }}>
          <label className="block text-xs text-gray-600">
            {t('vName')}
            <input value={form.name} maxLength={120} onChange={(e) => setForm({ ...form, name: e.target.value })} className={input} autoFocus />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs text-gray-600">
              {t('vKind')}
              <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })} className={input}>
                {VENDOR_KINDS.map((k) => (
                  <option key={k.key} value={k.key}>
                    {k[lang]}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs text-gray-600">
              {t('vOpening')}
              <input type="number" min={0} step="0.01" inputMode="decimal" value={form.opening} onChange={(e) => setForm({ ...form, opening: e.target.value })} className={input} />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs text-gray-600">
              {t('vPhone')}
              <input value={form.phone} maxLength={30} inputMode="tel" dir="ltr" onChange={(e) => setForm({ ...form, phone: e.target.value })} className={input} />
            </label>
            <label className="block text-xs text-gray-600">
              {t('vEmail')}
              <input value={form.email} maxLength={120} inputMode="email" dir="ltr" onChange={(e) => setForm({ ...form, email: e.target.value })} className={input} />
            </label>
          </div>
          <label className="block text-xs text-gray-600">
            {t('notes')}
            <textarea value={form.notes} maxLength={500} rows={2} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={input} />
          </label>
        </Modal>
      )}
    </div>
  );
}

// ─── Recurring ──────────────────────────────────────────────────────────────

interface Recurring {
  id: string;
  title: string;
  category: string;
  amount_egp: number;
  vendor_id: string | null;
  vendor_name: string | null;
  frequency: string;
  next_run: string;
  active: boolean;
}

const blankRecurring = () => ({ id: '', title: '', amount: '', category: 'rent', frequency: 'monthly', next_run: cairoToday(), vendor_id: '' });

export function ExpenseRecurring({ lang, vendors }: { lang: Lang; vendors: VendorOption[] }) {
  const { t, money, dayLabel, send, numLocale } = useHelpers(lang);
  const [items, setItems] = useState<Recurring[] | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [form, setForm] = useState<ReturnType<typeof blankRecurring> | null>(null);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/doctor/recurring-expenses?locale=${lang}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) setError(json.error ?? T.failed[lang]);
      else setItems(json.items ?? []);
    } catch {
      setError(T.failed[lang]);
    }
  }, [lang]);

  useEffect(() => {
    load();
  }, [load]);

  async function save() {
    if (!form) return;
    setSaving(true);
    setFormError('');
    const r = await send(form.id ? `/api/doctor/recurring-expenses/${form.id}` : '/api/doctor/recurring-expenses', form.id ? 'PATCH' : 'POST', {
      title: form.title,
      amount_egp: form.amount,
      category: form.category,
      frequency: form.frequency,
      next_run: form.next_run,
      vendor_id: form.vendor_id || null,
    });
    setSaving(false);
    if (r.error) {
      setFormError(r.error);
      return;
    }
    setForm(null);
    load();
  }

  async function runNow() {
    setRunning(true);
    setNotice('');
    const r = await send('/api/doctor/recurring-expenses/run', 'POST', {});
    setRunning(false);
    if (r.error) setError(r.error);
    else {
      const created = Number(r.json.created ?? 0);
      setNotice(created > 0 ? `${t('rCreated')} ${created.toLocaleString(numLocale)}` : t('rNothing'));
    }
    load();
  }

  async function toggle(item: Recurring) {
    const r = await send(`/api/doctor/recurring-expenses/${item.id}`, 'PATCH', { active: !item.active });
    if (r.error) setError(r.error);
    load();
  }

  async function remove(id: string) {
    if (!window.confirm(t('rConfirm'))) return;
    const r = await send(`/api/doctor/recurring-expenses/${id}?locale=${lang}`, 'DELETE');
    if (r.error) setError(r.error);
    load();
  }

  const freqLabel = (f: string) => FREQUENCIES.find((x) => x.key === f)?.[lang] ?? f;

  return (
    <div>
      <div className="mt-5 flex flex-wrap items-start justify-between gap-3">
        <p className="text-sm text-gray-500 max-w-xl">{t('rHint')}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={runNow} disabled={running} className="px-4 py-2 rounded-lg text-sm font-medium border border-teal-600 text-teal-600 hover:bg-teal-50 disabled:opacity-50">
            ⚡ {t('rRunNow')}
          </button>
          <button type="button" onClick={() => { setFormError(''); setForm(blankRecurring()); }} className={primary}>
            + {t('rAdd')}
          </button>
        </div>
      </div>
      {error && <div className="mt-4 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm px-4 py-3">{error}</div>}
      {notice && <div className="mt-4 rounded-lg bg-teal-50 border border-teal-200 text-teal-800 text-sm px-4 py-3">{notice}</div>}
      {!items && !error && <p className="mt-8 text-sm text-gray-500">{t('loading')}</p>}

      {items && items.length === 0 && <p className="mt-6 text-center text-sm text-gray-500 bg-white rounded-xl border border-gray-100 py-10">{t('rEmpty')}</p>}
      {items && items.length > 0 && (
        <section className="mt-6 bg-white rounded-2xl overflow-hidden shadow-card">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-gray-500 text-xs">
                <tr>
                  <th className="px-4 py-2 text-start font-medium">{t('rTitle')}</th>
                  <th className="px-4 py-2 text-start font-medium">{t('rFrequency')}</th>
                  <th className="px-4 py-2 text-start font-medium">{t('amount')}</th>
                  <th className="px-4 py-2 text-start font-medium">{t('rNext')}</th>
                  <th className="px-4 py-2" aria-hidden="true" />
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {items.map((r) => (
                  <tr key={r.id} className={r.active ? '' : 'opacity-60'}>
                    <td className="px-4 py-2 text-gray-900">
                      {r.title}
                      <span className="block text-xs text-gray-400">{[expenseCategoryLabel(r.category, lang), r.vendor_name].filter(Boolean).join(' · ')}</span>
                    </td>
                    <td className="px-4 py-2 text-gray-600 whitespace-nowrap">{freqLabel(r.frequency)}</td>
                    <td className="px-4 py-2 font-medium text-gray-900 whitespace-nowrap">{money(r.amount_egp)}</td>
                    <td className="px-4 py-2 text-gray-600 whitespace-nowrap">{r.active ? dayLabel(r.next_run) : t('rPaused')}</td>
                    <td className="px-4 py-2 whitespace-nowrap text-end">
                      <button type="button" onClick={() => toggle(r)} className="text-xs font-medium text-gray-600 hover:text-gray-800">
                        {r.active ? t('rPause') : t('rResume')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFormError('');
                          setForm({ id: r.id, title: r.title, amount: String(r.amount_egp), category: r.category, frequency: r.frequency, next_run: r.next_run, vendor_id: r.vendor_id ?? '' });
                        }}
                        className="ms-3 text-xs font-medium text-teal-700 hover:text-teal-800"
                      >
                        {t('change')}
                      </button>
                      <button type="button" onClick={() => remove(r.id)} className="ms-3 text-xs font-medium text-rose-600 hover:text-rose-700">
                        {t('remove')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {form && (
        <Modal title={form.id ? t('rEdit') : t('rAdd')} error={formError} saving={saving} onSave={save} onClose={() => setForm(null)} labels={{ save: t('save'), saving: t('saving'), cancel: t('cancel') }}>
          <label className="block text-xs text-gray-600">
            {t('rTitle')}
            <ChoiceInput kind="expense" side={lang} lang={lang} value={form.title} maxLength={160} onChange={(v) => setForm({ ...form, title: v })} className={input} autoFocus />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs text-gray-600">
              {t('amount')}
              <input type="number" min={0} step="0.01" inputMode="decimal" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className={input} />
            </label>
            <label className="block text-xs text-gray-600">
              {t('rFrequency')}
              <select value={form.frequency} onChange={(e) => setForm({ ...form, frequency: e.target.value })} className={input}>
                {FREQUENCIES.map((f) => (
                  <option key={f.key} value={f.key}>
                    {f[lang]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs text-gray-600">
              {t('rNext')}
              <input type="date" value={form.next_run} onChange={(e) => setForm({ ...form, next_run: e.target.value })} className={input} />
            </label>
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
          </div>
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
        </Modal>
      )}
    </div>
  );
}

// ─── Budgets ────────────────────────────────────────────────────────────────

interface BudgetRow {
  category: string;
  budget_egp: number | null;
  actual_egp: number;
}

export function ExpenseBudgets({ lang }: { lang: Lang }) {
  const { t, money, send, numLocale } = useHelpers(lang);
  const [month, setMonth] = useState(() => cairoToday().slice(0, 7));
  const [rows, setRows] = useState<BudgetRow[] | null>(null);
  const [totals, setTotals] = useState({ budget_egp: 0, actual_egp: 0 });
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await fetch(`/api/doctor/expense-budgets?month=${month}&locale=${lang}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? T.failed[lang]);
        return;
      }
      const list = (json.rows ?? []) as BudgetRow[];
      setRows(list);
      setTotals(json.totals ?? { budget_egp: 0, actual_egp: 0 });
      setDraft(Object.fromEntries(list.map((r) => [r.category, r.budget_egp != null ? String(r.budget_egp) : ''])));
    } catch {
      setError(T.failed[lang]);
    }
  }, [month, lang]);

  useEffect(() => {
    load();
  }, [load]);

  async function save() {
    setSaving(true);
    setSaved(false);
    const r = await send('/api/doctor/expense-budgets', 'PUT', { budgets: draft });
    setSaving(false);
    if (r.error) {
      setError(r.error);
      return;
    }
    setSaved(true);
    load();
  }

  const pct = (actual: number, budget: number) => `${Math.round((actual / budget) * 100).toLocaleString(numLocale)}%`;

  return (
    <div>
      <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
        <p className="text-sm text-gray-500 max-w-xl">{t('bHint')}</p>
        <label className="text-xs text-gray-500">
          {t('bMonth')}
          <input type="month" value={month} max={cairoToday().slice(0, 7)} onChange={(e) => e.target.value && setMonth(e.target.value)} className="block mt-1 rounded-lg border border-gray-300 px-2 py-1.5 text-sm text-gray-900" />
        </label>
      </div>
      {error && <div className="mt-4 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm px-4 py-3">{error}</div>}
      {!rows && !error && <p className="mt-8 text-sm text-gray-500">{t('loading')}</p>}

      {rows && (
        <>
          <div className="mt-5 grid grid-cols-3 gap-3">
            <Tile label={`${t('bBudget')} (${t('bTotal')})`} value={money(totals.budget_egp)} />
            <Tile label={`${t('bActual')} (${t('bTotal')})`} value={money(totals.actual_egp)} />
            <Tile
              label={t('bLeft')}
              value={totals.budget_egp > 0 ? money(Math.abs(totals.budget_egp - totals.actual_egp)) : '—'}
              hint={totals.budget_egp > 0 && totals.actual_egp > totals.budget_egp ? t('bOver') : undefined}
              tone={totals.budget_egp > 0 ? (totals.actual_egp > totals.budget_egp ? 'bad' : 'good') : undefined}
            />
          </div>

          <section className="mt-6 bg-white rounded-2xl overflow-hidden shadow-card">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-gray-500 text-xs">
                  <tr>
                    <th className="px-4 py-2 text-start font-medium">{t('category')}</th>
                    <th className="px-4 py-2 text-start font-medium">{t('bActual')}</th>
                    <th className="px-4 py-2 text-start font-medium">{t('bBudget')}</th>
                    <th className="px-4 py-2 text-start font-medium w-1/3">{t('bUsed')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {rows.map((r) => {
                    const over = r.budget_egp != null && r.actual_egp > r.budget_egp;
                    return (
                      <tr key={r.category}>
                        <td className="px-4 py-2 text-gray-900 whitespace-nowrap">{expenseCategoryLabel(r.category, lang)}</td>
                        <td className={`px-4 py-2 whitespace-nowrap font-medium ${over ? 'text-rose-600' : 'text-gray-900'}`}>{money(r.actual_egp)}</td>
                        <td className="px-4 py-2">
                          <input
                            type="number"
                            min={0}
                            step="1"
                            inputMode="decimal"
                            value={draft[r.category] ?? ''}
                            onChange={(e) => {
                              setSaved(false);
                              setDraft((d) => ({ ...d, [r.category]: e.target.value }));
                            }}
                            aria-label={`${t('bBudget')} — ${expenseCategoryLabel(r.category, lang)}`}
                            className="w-28 rounded-lg border border-gray-300 px-2 py-1 text-sm text-gray-900"
                          />
                        </td>
                        <td className="px-4 py-2">
                          {r.budget_egp != null ? (
                            <div className="flex items-center gap-2">
                              <div className="flex-1 h-1.5 rounded-full bg-gray-100">
                                <div
                                  className={`h-1.5 rounded-full ${over ? 'bg-gradient-to-r from-rose-600 to-rose-400' : 'bg-gradient-to-r from-teal-600 to-teal-400'}`}
                                  style={{ width: `${Math.min(100, (r.actual_egp / r.budget_egp) * 100)}%` }}
                                />
                              </div>
                              <span className={`text-xs whitespace-nowrap ${over ? 'text-rose-600 font-semibold' : 'text-gray-500'}`}>{pct(r.actual_egp, r.budget_egp)}</span>
                            </div>
                          ) : (
                            <span className="text-xs text-gray-300">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <div className="mt-4 flex items-center gap-3">
            <button type="button" onClick={save} disabled={saving} className={primary}>
              {saving ? t('saving') : t('bSave')}
            </button>
            {saved && <span className="text-sm text-emerald-700">✓ {t('bSaved')}</span>}
          </div>
        </>
      )}
    </div>
  );
}

function Tile({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: 'good' | 'warn' | 'bad' }) {
  const color = tone === 'good' ? 'text-teal-600' : tone === 'warn' ? 'text-amber-600' : tone === 'bad' ? 'text-rose-600' : 'text-navy';
  return (
    <div className="bg-white rounded-2xl p-4 shadow-card">
      <p className="text-xs text-gray-500">{label}</p>
      <p className={`mt-1 font-bold text-lg ${color}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-gray-400">{hint}</p>}
    </div>
  );
}
