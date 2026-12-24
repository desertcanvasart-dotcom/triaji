'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Lang } from '@triaji/shared/i18n';

/**
 * The insurance page's collections, per-insurer report and insurer list
 * (migration 088), plus the pieces the claims tab shares with them.
 */

export const IT = {
  egp: { ar: 'ج.م', en: 'EGP' },
  save: { ar: 'حفظ', en: 'Save' },
  saving: { ar: 'جارٍ الحفظ…', en: 'Saving…' },
  cancel: { ar: 'إلغاء', en: 'Cancel' },
  change: { ar: 'تعديل', en: 'Edit' },
  remove: { ar: 'حذف', en: 'Delete' },
  failed: { ar: 'حدث خطأ، حاول تاني', en: 'Something went wrong, please try again' },
  loading: { ar: 'جاري التحميل…', en: 'Loading…' },
  notReady: { ar: 'تحصيلات التأمين لسه مش متفعّلة على السيرفر.', en: 'Insurer collections are not switched on yet.' },
  noProfile: { ar: 'حسابك لسه مش مربوط بملف طبيب.', en: 'Your account is not linked to a doctor profile yet.' },
  thisMonth: { ar: 'الشهر ده', en: 'This month' },
  lastMonth: { ar: 'الشهر اللي فات', en: 'Last month' },
  thisYear: { ar: 'السنة دي', en: 'This year' },
  from: { ar: 'من', en: 'From' },
  to: { ar: 'إلى', en: 'To' },
  show: { ar: 'عرض', en: 'Show' },
  insurer: { ar: 'شركة التأمين', en: 'Insurer' },
  pick: { ar: '— اختار —', en: '— Pick —' },
  date: { ar: 'التاريخ', en: 'Date' },
  notes: { ar: 'ملاحظات (اختياري)', en: 'Notes (optional)' },
  print: { ar: 'طباعة / حفظ PDF', en: 'Print / save as PDF' },
  period: { ar: 'الفترة', en: 'Period' },

  // Collections
  cHint: {
    ar: 'كل مبلغ بيوصلك من شركة تأمين، ووزّعه على المطالبات اللي بيغطيها. اللي يفضل من غير توزيع بيتسجّل رصيد عند الشركة.',
    en: 'Each amount an insurer sends you, split across the claims it covers. Anything not split stays as credit with that insurer.',
  },
  cAdd: { ar: 'تسجيل تحصيل', en: 'Record a payment' },
  cAmount: { ar: 'المبلغ المستلم (ج.م)', en: 'Amount received (EGP)' },
  cRef: { ar: 'رقم الشيك / التحويل (اختياري)', en: 'Cheque / transfer no. (optional)' },
  cClaims: { ar: 'المطالبات المفتوحة', en: 'Open claims' },
  cNoClaims: { ar: 'مفيش مطالبات مفتوحة على الشركة دي.', en: 'This insurer has no open claims.' },
  cOldest: { ar: 'وزّع على الأقدم أولاً', en: 'Split oldest first' },
  cClear: { ar: 'امسح التوزيع', en: 'Clear the split' },
  cLeft: { ar: 'متبقي', en: 'left' },
  cAllocated: { ar: 'موزّع على مطالبات', en: 'Split across claims' },
  cUnallocated: { ar: 'غير موزّع (رصيد)', en: 'Not split (credit)' },
  cReceived: { ar: 'إجمالي المستلم', en: 'Total received' },
  cEmpty: { ar: 'مفيش تحصيلات في الفترة دي.', en: 'No payments in this period.' },
  cConfirm: {
    ar: 'تحذف التحصيل ده؟ المطالبات اللي كان بيغطيها هترجع مستحقة.',
    en: 'Delete this payment? The claims it covered will be owed again.',
  },
  cOver: { ar: 'الموزّع أكبر من المستلم', en: 'More is split than was received' },
  cOn: { ar: 'على', en: 'on' },
  cClaimsWord: { ar: 'مطالبة', en: 'claims' },
  cNoInsurers: { ar: 'ضيف شركات التأمين الأول من تبويب الشركات.', en: 'Add your insurers on the Insurers tab first.' },

  // Report
  rHint: {
    ar: 'المطالب والمحصّل والمرفوض للمطالبات اللي اتعملت في الفترة. أعمار الديون للمطالبات المفتوحة النهارده أياً كان تاريخها.',
    en: 'Claimed, collected and rejected for claims invoiced in the period. Aging covers every claim still open today, whatever its date.',
  },
  rClaims: { ar: 'مطالبات', en: 'Claims' },
  rClaimed: { ar: 'المطالب به', en: 'Claimed' },
  rCollected: { ar: 'المحصّل', en: 'Collected' },
  rRejected: { ar: 'المرفوض', en: 'Rejected' },
  rOutstanding: { ar: 'المتبقي', en: 'Outstanding' },
  rRate: { ar: 'نسبة التحصيل', en: 'Collection rate' },
  rRateHint: { ar: 'من اللي الشركة ردّت عليه', en: 'of what the insurer decided on' },
  rDays: { ar: 'متوسط أيام السداد', en: 'Avg. days to pay' },
  rReceived: { ar: 'استلمت في الفترة', en: 'Received in period' },
  rAging: { ar: 'أعمار المستحقات (النهارده)', en: 'Aging of what is owed (today)' },
  rOverdue: { ar: 'متأخر', en: 'Overdue' },
  rTotal: { ar: 'الإجمالي', en: 'Total' },
  rNone: { ar: 'بدون شركة', en: 'No insurer' },
  rEmpty: { ar: 'مفيش مطالبات تأمين في الفترة دي.', en: 'No insurance claims in this period.' },
  rDaysUnit: { ar: 'يوم', en: 'days' },
  rAmounts: { ar: 'المبالغ بالجنيه المصري.', en: 'Amounts in EGP.' },

  // Insurers
  iHint: {
    ar: 'الشركات اللي بتتعامل معاها. نسبة التغطية بتتملى لوحدها في الفاتورة، ومدة السداد بتحدد إمتى المطالبة تبقى متأخرة.',
    en: 'The insurers you work with. Coverage fills the invoice’s insurance share; payment terms decide when a claim is overdue.',
  },
  iAdd: { ar: 'شركة تأمين جديدة', en: 'New insurer' },
  iEdit: { ar: 'تعديل شركة التأمين', en: 'Edit insurer' },
  iName: { ar: 'الاسم', en: 'Name' },
  iProvider: { ar: 'من قايمة المنصة (اختياري)', en: 'From the platform list (optional)' },
  iCoverage: { ar: 'نسبة التغطية المعتادة %', en: 'Usual coverage %' },
  iTerms: { ar: 'مدة السداد (يوم)', en: 'Payment terms (days)' },
  iDiscount: { ar: 'خصم التعاقد % (اختياري)', en: 'Contract discount % (optional)' },
  iPrices: { ar: 'أسعار متفق عليها', en: 'Agreed prices' },
  iPricesHint: {
    ar: 'السعر المتفق عليه لنوع الكشف بيتحط في الفاتورة بدل سعرك. نوع الكشف اللي من غير سعر بياخد خصم التعاقد.',
    en: 'An agreed price replaces your own price on the invoice. A visit type without one takes the contract discount.',
  },
  iYourPrice: { ar: 'سعرك', en: 'your price' },
  iContract: { ar: 'التعاقد', en: 'Contract' },
  iDiscountShort: { ar: 'خصم', en: 'discount' },
  iAgreedCount: { ar: 'سعر متفق عليه', en: 'agreed price(s)' },
  iTermsDefault: { ar: 'افتراضي ٦٠ يوم', en: 'default 60 days' },
  iPhone: { ar: 'الهاتف (اختياري)', en: 'Phone (optional)' },
  iEmail: { ar: 'البريد الإلكتروني (اختياري)', en: 'Email (optional)' },
  iOpen: { ar: 'مطالبات مفتوحة', en: 'Open claims' },
  iOwed: { ar: 'المستحق', en: 'Owed' },
  iOff: { ar: 'موقوفة', en: 'Off' },
  iPause: { ar: 'إيقاف', en: 'Switch off' },
  iResume: { ar: 'تشغيل', en: 'Switch on' },
  iEmpty: { ar: 'مفيش شركات تأمين لسه.', en: 'No insurers yet.' },
  iConfirm: { ar: 'تحذف شركة التأمين دي؟', en: 'Delete this insurer?' },
};

export type Preset = 'thisMonth' | 'lastMonth' | 'thisYear';

export function cairoToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

export function presetRange(preset: Preset): { from: string; to: string } {
  const today = cairoToday();
  if (preset === 'thisYear') return { from: `${today.slice(0, 4)}-01-01`, to: today };
  const monthStart = `${today.slice(0, 8)}01`;
  if (preset === 'thisMonth') return { from: monthStart, to: today };
  const d = new Date(`${monthStart}T00:00:00Z`);
  d.setUTCDate(0);
  const lastEnd = d.toISOString().slice(0, 10);
  return { from: `${lastEnd.slice(0, 8)}01`, to: lastEnd };
}

export function useFmt(lang: Lang) {
  const t = (k: keyof typeof IT) => IT[k][lang];
  const numLocale = lang === 'ar' ? 'ar-EG' : 'en-US';
  const money = (v: number) => `${v.toLocaleString(numLocale, { maximumFractionDigits: 2 })} ${IT.egp[lang]}`;
  const dayLabel = (d: string) =>
    new Date(`${d}T00:00:00Z`).toLocaleDateString(numLocale, { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
  const count = (v: number) => v.toLocaleString(numLocale);
  const pct = (v: number | null) => (v == null ? '—' : `${Math.round(v * 100).toLocaleString(numLocale)}%`);
  const send = async (url: string, method: string, body?: Record<string, unknown>): Promise<{ error: string | null; json: Record<string, unknown> }> => {
    try {
      const res = await fetch(url, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify({ ...body, locale: lang }) : undefined,
      });
      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      return { error: res.ok ? null : ((json.error as string | undefined) ?? IT.failed[lang]), json };
    } catch {
      return { error: IT.failed[lang], json: {} };
    }
  };
  return { t, money, dayLabel, count, pct, send, numLocale };
}

export const inputCls = 'block w-full mt-1 rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500';
export const filterCls = 'block mt-1 rounded-lg border border-gray-300 px-2 py-1.5 text-sm text-gray-900 bg-white';
export const primaryCls = 'px-4 py-2 rounded-lg text-sm font-semibold bg-teal-600 text-white hover:bg-[#0a6363] disabled:opacity-50';

export interface InsurerOption {
  id: string;
  name: string;
  active: boolean;
}

/** The doctor's insurers, for the pickers on every tab. */
export function useInsurers(lang: Lang) {
  const [insurers, setInsurers] = useState<InsurerOption[]>([]);
  const reload = useCallback(async () => {
    try {
      const res = await fetch(`/api/doctor/insurers?locale=${lang}`, { cache: 'no-store' });
      if (!res.ok) return;
      const json = (await res.json()) as { insurers?: InsurerOption[] };
      setInsurers((json.insurers ?? []).map((i) => ({ id: i.id, name: i.name, active: i.active })));
    } catch {
      // The pickers just stay empty.
    }
  }, [lang]);
  useEffect(() => {
    reload();
  }, [reload]);
  return { insurers, reload };
}

/** Presets plus a from/to form. */
export function RangePicker({ lang, onChange, initial = 'thisMonth' }: { lang: Lang; onChange: (r: { from: string; to: string }) => void; initial?: Preset }) {
  const { t } = useFmt(lang);
  const [preset, setPreset] = useState<Preset | null>(initial);
  const [draft, setDraft] = useState(() => presetRange(initial));
  return (
    <form
      className="no-print flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!draft.from || !draft.to || draft.from > draft.to) return;
        setPreset(null);
        onChange(draft);
      }}
    >
      {(['thisMonth', 'lastMonth', 'thisYear'] as Preset[]).map((p) => (
        <button
          key={p}
          type="button"
          onClick={() => {
            const r = presetRange(p);
            setPreset(p);
            setDraft(r);
            onChange(r);
          }}
          className={`px-3 py-2 rounded-lg text-sm font-medium border transition-colors ${
            preset === p ? 'bg-teal-600 text-white border-teal-600' : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
          }`}
        >
          {t(p)}
        </button>
      ))}
      <label className="text-xs text-gray-500">
        {t('from')}
        <input type="date" value={draft.from} max={draft.to} onChange={(e) => setDraft((d) => ({ ...d, from: e.target.value }))} className={filterCls} />
      </label>
      <label className="text-xs text-gray-500">
        {t('to')}
        <input type="date" value={draft.to} min={draft.from} onChange={(e) => setDraft((d) => ({ ...d, to: e.target.value }))} className={filterCls} />
      </label>
      <button type="submit" className="px-4 py-2 rounded-lg text-sm font-medium bg-navy text-white hover:bg-[#14253b]">
        {t('show')}
      </button>
    </form>
  );
}

export function Tile({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: 'good' | 'warn' | 'bad' }) {
  const color = tone === 'good' ? 'text-teal-600' : tone === 'warn' ? 'text-amber-600' : tone === 'bad' ? 'text-rose-600' : 'text-navy';
  return (
    <div className="bg-white rounded-2xl p-4 shadow-card">
      <p className="text-xs text-gray-500">{label}</p>
      <p className={`mt-1 font-bold text-lg ${color}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-gray-400">{hint}</p>}
    </div>
  );
}

export function Modal({ title, error, saving, onSave, onClose, saveLabel, lang, wide, children }: {
  title: string;
  error: string;
  saving: boolean;
  onSave: () => void;
  onClose: () => void;
  saveLabel?: string;
  lang: Lang;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="no-print fixed inset-0 z-50 bg-teal-950/40 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => !saving && onClose()}>
      <div
        className={`bg-white w-full ${wide ? 'sm:max-w-2xl' : 'sm:max-w-md'} rounded-t-2xl sm:rounded-2xl p-5 space-y-3 max-h-[90vh] overflow-y-auto`}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-lg font-bold text-navy">{title}</h2>
        {error && <div className="rounded-lg bg-rose-50 text-rose-700 text-sm px-3 py-2">{error}</div>}
        {children}
        <div className="flex gap-2 pt-2">
          <button type="button" onClick={onSave} disabled={saving} className={`flex-1 ${primaryCls}`}>
            {saving ? IT.saving[lang] : (saveLabel ?? IT.save[lang])}
          </button>
          <button type="button" onClick={onClose} disabled={saving} className="px-4 py-2 rounded-lg text-sm font-medium border border-gray-300 text-gray-700 hover:bg-gray-50">
            {IT.cancel[lang]}
          </button>
        </div>
      </div>
    </div>
  );
}

const Notice = ({ children, tone = 'warn' }: { children: React.ReactNode; tone?: 'warn' | 'bad' }) => (
  <div className={`mt-5 rounded-lg border text-sm px-4 py-3 ${tone === 'bad' ? 'bg-rose-50 border-rose-200 text-rose-700' : 'bg-amber-50 border-amber-200 text-amber-800'}`}>{children}</div>
);
export { Notice };

// ─── Collections ────────────────────────────────────────────────────────────

interface Payment {
  id: string;
  insurer_name: string | null;
  payment_date: string;
  amount_egp: number;
  allocated_egp: number;
  unallocated_egp: number;
  claims: number;
  invoice_numbers: string[];
  reference: string | null;
  notes: string | null;
}

interface OpenClaim {
  id: string;
  invoice_number: string;
  invoice_date: string;
  patient_name: string;
  claim_ref: string | null;
  outstanding: number;
}

export function InsuranceCollections({ lang, insurers, onChanged }: { lang: Lang; insurers: InsurerOption[]; onChanged: () => void }) {
  const { t, money, dayLabel, count, send } = useFmt(lang);
  const [range, setRange] = useState(() => presetRange('thisMonth'));
  const [data, setData] = useState<{ available: boolean; items: Payment[]; totals: { received_egp: number; allocated_egp: number; unallocated_egp: number } } | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await fetch(`/api/doctor/insurer-payments?from=${range.from}&to=${range.to}&locale=${lang}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) setError(json.error ?? IT.failed[lang]);
      else setData(json);
    } catch {
      setError(IT.failed[lang]);
    }
  }, [range, lang]);

  useEffect(() => {
    load();
  }, [load]);

  async function remove(id: string) {
    if (!window.confirm(t('cConfirm'))) return;
    const r = await send(`/api/doctor/insurer-payments/${id}?locale=${lang}`, 'DELETE');
    if (r.error) setError(r.error);
    load();
    onChanged();
  }

  const active = insurers.filter((i) => i.active);

  return (
    <div>
      <div className="mt-5 flex flex-wrap items-start justify-between gap-3">
        <p className="text-sm text-gray-500 max-w-xl">{t('cHint')}</p>
        <button type="button" onClick={() => setOpen(true)} disabled={active.length === 0} className={primaryCls}>
          + {t('cAdd')}
        </button>
      </div>
      {active.length === 0 && <Notice>{t('cNoInsurers')}</Notice>}
      <div className="mt-4">
        <RangePicker lang={lang} onChange={setRange} />
      </div>
      {error && <Notice tone="bad">{error}</Notice>}
      {!data && !error && <p className="mt-8 text-sm text-gray-500">{t('loading')}</p>}
      {data && !data.available && <Notice>{t('notReady')}</Notice>}

      {data?.available && (
        <>
          <div className="mt-5 grid grid-cols-3 gap-3">
            <Tile label={t('cReceived')} value={money(data.totals.received_egp)} tone="good" />
            <Tile label={t('cAllocated')} value={money(data.totals.allocated_egp)} />
            <Tile label={t('cUnallocated')} value={money(data.totals.unallocated_egp)} tone={data.totals.unallocated_egp > 0 ? 'warn' : undefined} />
          </div>
          {data.items.length === 0 ? (
            <p className="mt-6 text-center text-sm text-gray-500 bg-white rounded-xl border border-gray-100 py-10">{t('cEmpty')}</p>
          ) : (
            <section className="mt-6 bg-white rounded-2xl overflow-hidden shadow-card">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 text-gray-500 text-xs">
                    <tr>
                      <th className="px-4 py-2 text-start font-medium">{t('date')}</th>
                      <th className="px-4 py-2 text-start font-medium">{t('insurer')}</th>
                      <th className="px-4 py-2 text-start font-medium">{t('cReceived')}</th>
                      <th className="px-4 py-2 text-start font-medium">{t('cAllocated')}</th>
                      <th className="px-4 py-2" aria-hidden="true" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {data.items.map((p) => (
                      <tr key={p.id}>
                        <td className="px-4 py-2 text-gray-600 whitespace-nowrap">{dayLabel(p.payment_date)}</td>
                        <td className="px-4 py-2 text-gray-900">
                          {p.insurer_name}
                          {(p.reference || p.notes) && <span className="block text-xs text-gray-400">{[p.reference, p.notes].filter(Boolean).join(' · ')}</span>}
                        </td>
                        <td className="px-4 py-2 font-medium text-gray-900 whitespace-nowrap">{money(p.amount_egp)}</td>
                        <td className="px-4 py-2 text-gray-600">
                          {money(p.allocated_egp)} {t('cOn')} {count(p.claims)} {t('cClaimsWord')}
                          {p.invoice_numbers.length > 0 && <span className="block text-xs text-gray-400" dir="ltr">{p.invoice_numbers.slice(0, 6).join(', ')}{p.invoice_numbers.length > 6 ? '…' : ''}</span>}
                          {p.unallocated_egp > 0 && (
                            <span className="block text-xs text-amber-600">
                              {t('cUnallocated')}: {money(p.unallocated_egp)}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2 whitespace-nowrap text-end">
                          <button type="button" onClick={() => remove(p.id)} className="text-xs font-medium text-rose-600 hover:text-rose-700">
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

      {open && (
        <PaymentDialog
          lang={lang}
          insurers={active}
          onClose={() => setOpen(false)}
          onDone={() => {
            setOpen(false);
            load();
            onChanged();
          }}
        />
      )}
    </div>
  );
}

function PaymentDialog({ lang, insurers, onClose, onDone }: { lang: Lang; insurers: InsurerOption[]; onClose: () => void; onDone: () => void }) {
  const { t, money, dayLabel, send } = useFmt(lang);
  const [insurerId, setInsurerId] = useState(insurers.length === 1 ? (insurers[0]?.id ?? '') : '');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(cairoToday());
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [claims, setClaims] = useState<OpenClaim[] | null>(null);
  const [split, setSplit] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setClaims(null);
    setSplit({});
    if (!insurerId) return;
    let live = true;
    fetch(`/api/doctor/insurer-claims?scope=open&insurer=${insurerId}&locale=${lang}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((j: { items?: OpenClaim[] }) => {
        // Oldest first: that is the order money is usually applied in.
        if (live) setClaims([...(j.items ?? [])].sort((a, b) => a.invoice_date.localeCompare(b.invoice_date) || a.invoice_number.localeCompare(b.invoice_number)));
      })
      .catch(() => live && setClaims([]));
    return () => {
      live = false;
    };
  }, [insurerId, lang]);

  const n = (v: string) => {
    const x = parseFloat(v);
    return Number.isFinite(x) && x > 0 ? x : 0;
  };
  const received = n(amount);
  const allocated = Math.round(Object.values(split).reduce((a, v) => a + n(v), 0) * 100) / 100;
  const over = allocated > received + 0.001;

  function oldestFirst() {
    let left = received;
    const next: Record<string, string> = {};
    for (const c of claims ?? []) {
      if (left <= 0) break;
      const take = Math.min(left, c.outstanding);
      next[c.id] = String(Math.round(take * 100) / 100);
      left = Math.round((left - take) * 100) / 100;
    }
    setSplit(next);
  }

  async function save() {
    if (over) {
      setError(t('cOver'));
      return;
    }
    setSaving(true);
    setError('');
    const r = await send('/api/doctor/insurer-payments', 'POST', {
      insurer_id: insurerId,
      amount_egp: amount,
      payment_date: date,
      reference,
      notes,
      allocations: Object.entries(split)
        .filter(([, v]) => n(v) > 0)
        .map(([invoice_id, v]) => ({ invoice_id, amount_egp: n(v) })),
    });
    setSaving(false);
    if (r.error) setError(r.error);
    else onDone();
  }

  return (
    <Modal title={t('cAdd')} error={error} saving={saving} onSave={save} onClose={onClose} lang={lang} wide>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <label className="block text-xs text-gray-600">
          {t('insurer')}
          <select value={insurerId} onChange={(e) => setInsurerId(e.target.value)} className={inputCls} autoFocus>
            <option value="">{t('pick')}</option>
            {insurers.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-xs text-gray-600">
          {t('cAmount')}
          <input type="number" min={0} step="0.01" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={inputCls} />
        </label>
        <label className="block text-xs text-gray-600">
          {t('date')}
          <input type="date" value={date} max={cairoToday()} onChange={(e) => setDate(e.target.value)} className={inputCls} />
        </label>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block text-xs text-gray-600">
          {t('cRef')}
          <input value={reference} maxLength={80} dir="ltr" onChange={(e) => setReference(e.target.value)} className={inputCls} />
        </label>
        <label className="block text-xs text-gray-600">
          {t('notes')}
          <input value={notes} maxLength={500} onChange={(e) => setNotes(e.target.value)} className={inputCls} />
        </label>
      </div>

      {insurerId && (
        <div className="rounded-xl border border-gray-100">
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-gray-100 bg-gray-50 rounded-t-xl">
            <span className="text-sm font-semibold text-navy">{t('cClaims')}</span>
            {claims && claims.length > 0 && (
              <span className="flex gap-3 text-xs">
                <button type="button" onClick={oldestFirst} disabled={received <= 0} className="font-semibold text-teal-700 hover:text-teal-800 disabled:opacity-40">
                  ⇣ {t('cOldest')}
                </button>
                <button type="button" onClick={() => setSplit({})} className="font-medium text-gray-500 hover:text-gray-700">
                  {t('cClear')}
                </button>
              </span>
            )}
          </div>
          {!claims && <p className="px-3 py-4 text-sm text-gray-500">{t('loading')}</p>}
          {claims && claims.length === 0 && <p className="px-3 py-4 text-sm text-gray-500">{t('cNoClaims')}</p>}
          {claims && claims.length > 0 && (
            <ul className="divide-y divide-gray-50 max-h-64 overflow-y-auto">
              {claims.map((c) => (
                <li key={c.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <div className="flex-1 min-w-0">
                    <p className="text-gray-900 truncate">
                      {c.patient_name} <span className="text-xs text-gray-400" dir="ltr">#{c.invoice_number}</span>
                    </p>
                    <p className="text-xs text-gray-400">
                      {dayLabel(c.invoice_date)}
                      {c.claim_ref ? ` · ${c.claim_ref}` : ''} · {money(c.outstanding)} {t('cLeft')}
                    </p>
                  </div>
                  <input
                    type="number"
                    min={0}
                    max={c.outstanding}
                    step="0.01"
                    inputMode="decimal"
                    value={split[c.id] ?? ''}
                    onChange={(e) => setSplit((s) => ({ ...s, [c.id]: e.target.value }))}
                    aria-label={`${c.patient_name} #${c.invoice_number}`}
                    className="w-28 rounded-lg border border-gray-300 px-2 py-1 text-sm text-gray-900"
                  />
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap justify-between gap-2 px-3 py-2 border-t border-gray-100 text-xs">
            <span className={over ? 'text-rose-600 font-semibold' : 'text-gray-600'}>
              {t('cAllocated')}: {money(allocated)}
            </span>
            <span className="text-gray-600">
              {t('cUnallocated')}: {money(Math.max(0, Math.round((received - allocated) * 100) / 100))}
            </span>
          </div>
        </div>
      )}
    </Modal>
  );
}

// ─── Per-insurer report ─────────────────────────────────────────────────────

type AgingKey = 'd0_30' | 'd31_60' | 'd61_90' | 'd90_plus';
const AGING: { key: AgingKey; ar: string; en: string }[] = [
  { key: 'd0_30', ar: '٠–٣٠ يوم', en: '0–30 days' },
  { key: 'd31_60', ar: '٣١–٦٠ يوم', en: '31–60 days' },
  { key: 'd61_90', ar: '٦١–٩٠ يوم', en: '61–90 days' },
  { key: 'd90_plus', ar: 'أكتر من ٩٠', en: 'Over 90' },
];

interface ReportRow {
  insurer_id: string | null;
  name: string | null;
  claims: number;
  claimed_egp: number;
  collected_egp: number;
  rejected_egp: number;
  outstanding_egp: number;
  overdue_egp: number;
  collection_rate: number | null;
  avg_days_to_pay: number | null;
  received_egp: number;
  aging: Record<AgingKey, number>;
}

export function InsuranceReport({ lang }: { lang: Lang }) {
  const { t, money, dayLabel, count, pct, numLocale } = useFmt(lang);
  // Table cells show the number alone; the tables say once that amounts are in EGP.
  const amt = (v: number) => v.toLocaleString(numLocale, { maximumFractionDigits: 2 });
  const [range, setRange] = useState(() => presetRange('thisMonth'));
  const [data, setData] = useState<{ available: boolean; has_profile: boolean; rows: ReportRow[]; totals: Omit<ReportRow, 'insurer_id' | 'name'> } | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await fetch(`/api/doctor/insurer-report?from=${range.from}&to=${range.to}&locale=${lang}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) setError(json.error ?? IT.failed[lang]);
      else setData(json);
    } catch {
      setError(IT.failed[lang]);
    }
  }, [range, lang]);

  useEffect(() => {
    load();
  }, [load]);

  const name = (r: { name: string | null; insurer_id: string | null }) => r.name ?? (r.insurer_id ? '—' : t('rNone'));
  const inPeriod = data?.rows.filter((r) => r.claims > 0 || r.received_egp > 0) ?? [];
  const owing = data?.rows.filter((r) => Object.values(r.aging).some((v) => v > 0)) ?? [];
  const th = 'px-2.5 py-2 text-start font-medium align-bottom leading-tight';
  const td = 'px-2.5 py-2 whitespace-nowrap';

  return (
    <div className="insurance-print">
      <style>{`
        @media print {
          @page { size: A4 landscape; margin: 10mm; }
          body * { visibility: hidden !important; }
          .insurance-print, .insurance-print * { visibility: visible !important; }
          .insurance-print { position: absolute !important; inset: 0 !important; background: #fff !important; }
          .insurance-print .no-print { display: none !important; }
          .insurance-print .print-only { display: block !important; }
          .insurance-print section { box-shadow: none !important; break-inside: avoid; }
          .insurance-print .overflow-x-auto { overflow: visible !important; }
        }
      `}</style>
      <div className="print-only hidden">
        <h2 className="text-xl font-bold text-navy">{lang === 'ar' ? 'تقرير شركات التأمين' : 'Per-insurer report'}</h2>
        <p className="text-sm text-gray-600">
          {t('period')}: {dayLabel(range.from)} — {dayLabel(range.to)}
        </p>
      </div>

      <p className="no-print mt-5 text-sm text-gray-500 max-w-2xl">{t('rHint')}</p>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
        <RangePicker lang={lang} onChange={setRange} />
        {data?.available && (
          <button type="button" onClick={() => window.print()} className="no-print text-sm font-medium text-teal-700 hover:text-teal-800">
            🖨 {t('print')}
          </button>
        )}
      </div>
      {error && <Notice tone="bad">{error}</Notice>}
      {!data && !error && <p className="mt-8 text-sm text-gray-500">{t('loading')}</p>}
      {data && !data.has_profile && <Notice>{t('noProfile')}</Notice>}
      {data && data.has_profile && !data.available && <Notice>{t('notReady')}</Notice>}

      {data?.available && data.has_profile && (
        <>
          <div className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Tile label={t('rClaimed')} value={money(data.totals.claimed_egp)} hint={`${count(data.totals.claims)} ${t('rClaims')}`} />
            <Tile label={t('rCollected')} value={money(data.totals.collected_egp)} tone="good" hint={`${t('rRate')}: ${pct(data.totals.collection_rate)}`} />
            <Tile label={t('rRejected')} value={money(data.totals.rejected_egp)} tone={data.totals.rejected_egp > 0 ? 'bad' : undefined} />
            <Tile label={t('rReceived')} value={money(data.totals.received_egp)} hint={data.totals.avg_days_to_pay != null ? `${t('rDays')}: ${count(data.totals.avg_days_to_pay)}` : undefined} />
          </div>

          {inPeriod.length === 0 ? (
            <p className="mt-6 text-center text-sm text-gray-500 bg-white rounded-xl border border-gray-100 py-10">{t('rEmpty')}</p>
          ) : (
            <section className="mt-6 bg-white rounded-2xl overflow-hidden shadow-card">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 text-gray-500 text-xs">
                    <tr>
                      <th className={th}>{t('insurer')}</th>
                      <th className={th}>{t('rClaims')}</th>
                      <th className={th}>{t('rClaimed')}</th>
                      <th className={th}>{t('rCollected')}</th>
                      <th className={th}>{t('rRejected')}</th>
                      <th className={th}>{t('rOutstanding')}</th>
                      <th className={th} title={t('rRateHint')}>{t('rRate')}</th>
                      <th className={th}>{t('rDays')}</th>
                      <th className={th}>{t('rReceived')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {inPeriod.map((r) => (
                      <tr key={r.insurer_id ?? 'none'}>
                        <td className="px-2.5 py-2 text-gray-900">{name(r)}</td>
                        <td className={`${td} text-gray-600`}>{count(r.claims)}</td>
                        <td className={`${td} text-gray-900`}>{amt(r.claimed_egp)}</td>
                        <td className={`${td} text-teal-600 font-medium`}>{amt(r.collected_egp)}</td>
                        <td className={`${td} ${r.rejected_egp > 0 ? 'text-rose-600' : 'text-gray-400'}`}>{amt(r.rejected_egp)}</td>
                        <td className={`${td} ${r.outstanding_egp > 0 ? 'text-amber-600 font-medium' : 'text-gray-400'}`}>{amt(r.outstanding_egp)}</td>
                        <td className={`${td} text-gray-600`}>{pct(r.collection_rate)}</td>
                        <td className={`${td} text-gray-600`}>{r.avg_days_to_pay != null ? `${count(r.avg_days_to_pay)} ${t('rDaysUnit')}` : '—'}</td>
                        <td className={`${td} text-gray-900`}>{amt(r.received_egp)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-gray-50 font-semibold text-navy">
                    <tr>
                      <td className="px-2.5 py-2">{t('rTotal')}</td>
                      <td className={td}>{count(data.totals.claims)}</td>
                      <td className={td}>{amt(data.totals.claimed_egp)}</td>
                      <td className={td}>{amt(data.totals.collected_egp)}</td>
                      <td className={td}>{amt(data.totals.rejected_egp)}</td>
                      <td className={td}>{amt(data.totals.outstanding_egp)}</td>
                      <td className={td}>{pct(data.totals.collection_rate)}</td>
                      <td className={td}>{data.totals.avg_days_to_pay != null ? `${count(data.totals.avg_days_to_pay)} ${t('rDaysUnit')}` : '—'}</td>
                      <td className={td}>{amt(data.totals.received_egp)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
              <p className="px-4 py-2 text-xs text-gray-400 border-t border-gray-100">{t('rAmounts')}</p>
            </section>
          )}

          {owing.length > 0 && (
            <section className="mt-6 bg-white rounded-2xl overflow-hidden shadow-card">
              <h2 className="px-4 py-3 text-sm font-semibold text-navy border-b border-gray-100">{t('rAging')}</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 text-gray-500 text-xs">
                    <tr>
                      <th className={th}>{t('insurer')}</th>
                      {AGING.map((a) => (
                        <th key={a.key} className={th}>
                          {a[lang]}
                        </th>
                      ))}
                      <th className={th}>{t('rOverdue')}</th>
                      <th className={th}>{t('rTotal')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {owing.map((r) => {
                      const total = AGING.reduce((a, b) => a + r.aging[b.key], 0);
                      return (
                        <tr key={r.insurer_id ?? 'none'}>
                          <td className="px-2.5 py-2 text-gray-900">{name(r)}</td>
                          {AGING.map((a) => (
                            <td key={a.key} className={`${td} ${r.aging[a.key] > 0 ? (a.key === 'd90_plus' ? 'text-rose-600 font-medium' : 'text-gray-900') : 'text-gray-300'}`}>
                              {amt(r.aging[a.key])}
                            </td>
                          ))}
                          <td className={`${td} ${r.overdue_egp > 0 ? 'text-rose-600 font-semibold' : 'text-gray-300'}`}>{amt(r.overdue_egp)}</td>
                          <td className={`${td} font-semibold text-gray-900`}>{amt(Math.round(total * 100) / 100)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="bg-gray-50 font-semibold text-navy">
                    <tr>
                      <td className="px-2.5 py-2">{t('rTotal')}</td>
                      {AGING.map((a) => (
                        <td key={a.key} className={td}>
                          {amt(data.totals.aging[a.key])}
                        </td>
                      ))}
                      <td className={td}>{amt(data.totals.overdue_egp)}</td>
                      <td className={td}>{amt(Math.round(AGING.reduce((s, a) => s + data.totals.aging[a.key], 0) * 100) / 100)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
              <p className="px-4 py-2 text-xs text-gray-400 border-t border-gray-100">{t('rAmounts')}</p>
            </section>
          )}
        </>
      )}
    </div>
  );
}

// ─── Insurers ───────────────────────────────────────────────────────────────

interface Insurer {
  id: string;
  name: string;
  provider_code: string | null;
  coverage_pct: number | null;
  payment_terms_days: number | null;
  discount_pct: number | null;
  prices: Record<string, number>;
  phone: string | null;
  email: string | null;
  notes: string | null;
  active: boolean;
  open_claims: number;
  outstanding_egp: number;
}

const blankInsurer = () => ({
  id: '', name: '', provider_code: '', coverage: '', terms: '', discount: '', prices: {} as Record<string, string>, phone: '', email: '', notes: '',
});

export function InsuranceInsurers({ lang, onChanged }: { lang: Lang; onChanged: () => void }) {
  const { t, money, count, send } = useFmt(lang);
  const [data, setData] = useState<{ available: boolean; insurers: Insurer[]; providers: { code: string; name: string }[] } | null>(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState<ReturnType<typeof blankInsurer> | null>(null);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  // The doctor's visit types, so a contract can fix a price for each.
  const [visitTypes, setVisitTypes] = useState<{ id: string; name: string; price_egp: number | null }[]>([]);
  useEffect(() => {
    let live = true;
    fetch(`/api/doctor/visit-types?locale=${lang}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => live && Array.isArray(j?.visit_types) && setVisitTypes(j.visit_types))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [lang]);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/doctor/insurers?locale=${lang}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) setError(json.error ?? IT.failed[lang]);
      else setData(json);
    } catch {
      setError(IT.failed[lang]);
    }
  }, [lang]);

  useEffect(() => {
    load();
  }, [load]);

  const changed = () => {
    load();
    onChanged();
  };

  async function save() {
    if (!form) return;
    setSaving(true);
    setFormError('');
    const r = await send(form.id ? `/api/doctor/insurers/${form.id}` : '/api/doctor/insurers', form.id ? 'PATCH' : 'POST', {
      name: form.name,
      provider_code: form.provider_code || null,
      coverage_pct: form.coverage,
      payment_terms_days: form.terms,
      discount_pct: form.discount,
      // Every visit type is sent, so an emptied price is removed.
      prices: Object.fromEntries(visitTypes.map((v) => [v.id, form.prices[v.id] ?? ''])),
      phone: form.phone,
      email: form.email,
      notes: form.notes,
      ...(form.id ? { active: data?.insurers.find((i) => i.id === form.id)?.active ?? true } : {}),
    });
    setSaving(false);
    if (r.error) {
      setFormError(r.error);
      return;
    }
    setForm(null);
    changed();
  }

  async function toggle(i: Insurer) {
    const r = await send(`/api/doctor/insurers/${i.id}`, 'PATCH', { active: !i.active });
    if (r.error) setError(r.error);
    changed();
  }

  async function remove(id: string) {
    if (!window.confirm(t('iConfirm'))) return;
    setError('');
    const r = await send(`/api/doctor/insurers/${id}?locale=${lang}`, 'DELETE');
    if (r.error) setError(r.error);
    changed();
  }

  const providerName = (code: string | null) => (code ? data?.providers.find((p) => p.code === code)?.name ?? code : null);

  return (
    <div>
      <div className="mt-5 flex flex-wrap items-start justify-between gap-3">
        <p className="text-sm text-gray-500 max-w-xl">{t('iHint')}</p>
        <button
          type="button"
          onClick={() => {
            setFormError('');
            setForm(blankInsurer());
          }}
          disabled={!data?.available}
          className={primaryCls}
        >
          + {t('iAdd')}
        </button>
      </div>
      {error && <Notice tone="bad">{error}</Notice>}
      {!data && !error && <p className="mt-8 text-sm text-gray-500">{t('loading')}</p>}
      {data && !data.available && <Notice>{t('notReady')}</Notice>}

      {data?.available && data.insurers.length === 0 && (
        <p className="mt-6 text-center text-sm text-gray-500 bg-white rounded-xl border border-gray-100 py-10">{t('iEmpty')}</p>
      )}
      {data?.available && data.insurers.length > 0 && (
        <section className="mt-6 bg-white rounded-2xl overflow-hidden shadow-card">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-gray-500 text-xs">
                <tr>
                  <th className="px-4 py-2 text-start font-medium">{t('iName')}</th>
                  <th className="px-4 py-2 text-start font-medium">{t('iCoverage')}</th>
                  <th className="px-4 py-2 text-start font-medium">{t('iTerms')}</th>
                  <th className="px-4 py-2 text-start font-medium">{t('iOwed')}</th>
                  <th className="px-4 py-2" aria-hidden="true" />
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {data.insurers.map((i) => (
                  <tr key={i.id} className={i.active ? '' : 'opacity-60'}>
                    <td className="px-4 py-2 text-gray-900">
                      {i.name}
                      {!i.active && <span className="ms-2 text-[10px] rounded-full bg-gray-100 text-gray-500 px-1.5 py-0.5">{t('iOff')}</span>}
                      {(providerName(i.provider_code) || i.phone) && (
                        <span className="block text-xs text-gray-400">{[providerName(i.provider_code), i.phone].filter(Boolean).join(' · ')}</span>
                      )}
                      {(i.discount_pct != null || Object.keys(i.prices ?? {}).length > 0) && (
                        <span className="block text-xs text-teal-700">
                          {t('iContract')}:{' '}
                          {[
                            i.discount_pct != null ? `${t('iDiscountShort')} ${count(i.discount_pct)}%` : null,
                            Object.keys(i.prices ?? {}).length > 0 ? `${count(Object.keys(i.prices).length)} ${t('iAgreedCount')}` : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2 text-gray-600 whitespace-nowrap">{i.coverage_pct != null ? `${count(i.coverage_pct)}%` : '—'}</td>
                    <td className="px-4 py-2 text-gray-600 whitespace-nowrap">
                      {i.payment_terms_days != null ? `${count(i.payment_terms_days)} ${t('rDaysUnit')}` : <span className="text-gray-400">{t('iTermsDefault')}</span>}
                    </td>
                    <td className={`px-4 py-2 whitespace-nowrap ${i.outstanding_egp > 0 ? 'text-amber-600 font-semibold' : 'text-gray-400'}`}>
                      {money(i.outstanding_egp)}
                      {i.open_claims > 0 && (
                        <span className="block text-xs font-normal text-gray-400">
                          {count(i.open_claims)} {t('iOpen')}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2 whitespace-nowrap text-end">
                      <button type="button" onClick={() => toggle(i)} className="text-xs font-medium text-gray-600 hover:text-gray-800">
                        {i.active ? t('iPause') : t('iResume')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFormError('');
                          setForm({
                            id: i.id,
                            name: i.name,
                            provider_code: i.provider_code ?? '',
                            coverage: i.coverage_pct != null ? String(i.coverage_pct) : '',
                            terms: i.payment_terms_days != null ? String(i.payment_terms_days) : '',
                            discount: i.discount_pct != null ? String(i.discount_pct) : '',
                            prices: Object.fromEntries(Object.entries(i.prices ?? {}).map(([id, p]) => [id, String(p)])),
                            phone: i.phone ?? '',
                            email: i.email ?? '',
                            notes: i.notes ?? '',
                          });
                        }}
                        className="ms-3 text-xs font-medium text-teal-700 hover:text-teal-800"
                      >
                        {t('change')}
                      </button>
                      <button type="button" onClick={() => remove(i.id)} className="ms-3 text-xs font-medium text-rose-600 hover:text-rose-700">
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

      {form && data && (
        <Modal title={form.id ? t('iEdit') : t('iAdd')} error={formError} saving={saving} onSave={save} onClose={() => setForm(null)} lang={lang}>
          <label className="block text-xs text-gray-600">
            {t('iProvider')}
            <select
              value={form.provider_code}
              onChange={(e) => {
                const code = e.target.value;
                const p = data.providers.find((x) => x.code === code);
                setForm({ ...form, provider_code: code, name: form.name.trim() ? form.name : (p?.name ?? '') });
              }}
              className={inputCls}
            >
              <option value="">{t('pick')}</option>
              {data.providers.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs text-gray-600">
            {t('iName')}
            <input value={form.name} maxLength={120} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs text-gray-600">
              {t('iCoverage')}
              <input type="number" min={1} max={100} step="0.01" inputMode="decimal" value={form.coverage} onChange={(e) => setForm({ ...form, coverage: e.target.value })} className={inputCls} />
            </label>
            <label className="block text-xs text-gray-600">
              {t('iTerms')}
              <input type="number" min={0} max={365} step="1" inputMode="numeric" placeholder={t('iTermsDefault')} value={form.terms} onChange={(e) => setForm({ ...form, terms: e.target.value })} className={inputCls} />
            </label>
          </div>
          <label className="block text-xs text-gray-600">
            {t('iDiscount')}
            <input type="number" min={1} max={100} step="0.01" inputMode="decimal" value={form.discount} onChange={(e) => setForm({ ...form, discount: e.target.value })} className={inputCls} />
          </label>
          {visitTypes.length > 0 && (
            <fieldset className="rounded-lg border border-gray-200 p-3">
              <legend className="px-1 text-xs font-medium text-gray-700">{t('iPrices')}</legend>
              <p className="mb-2 text-xs text-gray-500">{t('iPricesHint')}</p>
              <div className="space-y-2">
                {visitTypes.map((v) => (
                  <label key={v.id} className="flex items-center justify-between gap-3 text-xs text-gray-600">
                    <span>
                      {v.name}
                      {v.price_egp != null && (
                        <span className="ms-1 text-gray-400">
                          ({t('iYourPrice')} {money(v.price_egp)})
                        </span>
                      )}
                    </span>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      inputMode="decimal"
                      dir="ltr"
                      value={form.prices[v.id] ?? ''}
                      onChange={(e) => setForm({ ...form, prices: { ...form.prices, [v.id]: e.target.value } })}
                      className="w-28 rounded-lg border border-gray-300 px-2 py-1.5 text-sm"
                    />
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs text-gray-600">
              {t('iPhone')}
              <input value={form.phone} maxLength={30} inputMode="tel" dir="ltr" onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputCls} />
            </label>
            <label className="block text-xs text-gray-600">
              {t('iEmail')}
              <input value={form.email} maxLength={120} inputMode="email" dir="ltr" onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputCls} />
            </label>
          </div>
          <label className="block text-xs text-gray-600">
            {t('notes')}
            <textarea value={form.notes} maxLength={500} rows={2} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputCls} />
          </label>
        </Modal>
      )}
    </div>
  );
}
