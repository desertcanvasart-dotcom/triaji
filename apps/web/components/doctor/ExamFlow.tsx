'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';

/**
 * Keeps the day moving from the exam page itself, so the doctor does not have
 * to go back to the Today screen between patients:
 *
 *  - useExamFlow    — where this visit stands in today's queue, who is next,
 *                     and what has been billed for it.
 *  - ExamFlowStrip  — queue number, next patient, and a bar that jumps to any
 *                     section of the page.
 *  - ExamBillingCard — what the patient owes: the visit price plus extras
 *                     picked from the doctor's saved price list.
 */

type Lang = 'ar' | 'en';

export interface ExamFlowInvoice {
  id: string;
  invoice_number: string;
  status: string;
  lines: { description: string; qty: number; unit_price_egp: number }[];
  subtotal_egp: number;
  discount_egp: number;
  insurance_egp: number;
  patient_pays_egp: number;
  paid_egp: number;
  remaining_egp: number;
}

export interface ExamFlowData {
  booking_status: string;
  visit: { queue_id: string; queue_number: number; status: string } | null;
  next: { queue_id: string; booking_id: string | null; queue_number: number; name: string | null } | null;
  waiting_count: number;
  visit_type: { id: string; name: string; price_egp: number | null } | null;
  visit_price_egp: number | null;
  invoices: ExamFlowInvoice[];
  totals: { due_egp: number; paid_egp: number; remaining_egp: number };
}

interface PriceItem {
  id: string;
  name: string;
  price_egp: number;
}

const STR = {
  ar: {
    queueNo: 'الدور رقم',
    inRoom: 'قيد الكشف',
    waiting: 'في الانتظار',
    done: 'انتهى الكشف',
    next: 'التالي',
    noNext: 'مفيش حد مستني دلوقتي',
    moreWaiting: (n: number) => `و${n} غيره مستنيين`,
    patient: 'مريض',
    jump: 'الانتقال إلى',
    title: 'المبالغ المطلوب تحصيلها',
    hint: 'سعر الكشف وأي إضافات فوقه. الأصناف الجديدة بتتحفظ في قائمة أسعارك للمرات الجاية.',
    visit: 'كشف',
    invoice: 'فاتورة',
    paid: 'مدفوعة',
    unpaid: 'غير مدفوعة',
    print: 'طباعة الإيصال',
    collect: 'تحصيل',
    total: 'إجمالي المستحق',
    paidSum: 'المدفوع',
    remaining: 'المتبقي',
    newInvoice: 'فاتورة جديدة',
    extras: 'إضافات على فاتورة جديدة',
    pick: '— اختر صنفًا —',
    newItem: '+ صنف جديد…',
    qty: 'الكمية',
    add: 'إضافة',
    itemName: 'اسم الصنف',
    price: 'السعر',
    saveToList: 'احفظه في قائمة أسعاري',
    remove: 'حذف',
    empty: 'مفيش أصناف في الفاتورة.',
    method: 'طريقة الدفع',
    cash: 'نقدي',
    card: 'بطاقة',
    bank_transfer: 'تحويل',
    issue: 'إصدار الفاتورة',
    issuePaid: 'إصدار وتحصيل',
    saving: 'جارٍ الحفظ…',
    failed: 'حدث خطأ، حاول تاني',
    needItem: 'اختار صنف أو اكتب اسمه وسعره',
    manage: 'قائمة أسعاري',
    listEmpty: 'القائمة فاضية. أضف صنفًا جديدًا وهيتحفظ هنا.',
    notReady: 'قائمة الأسعار لسه مش متفعّلة، لكن تقدر تكتب الأصناف يدويًا.',
    egp: 'ج.م',
    otherTools: 'الخصم ونصيب التأمين من شاشة «اليوم».',
  },
  en: {
    queueNo: 'Queue no.',
    inRoom: 'In the room',
    waiting: 'Waiting',
    done: 'Exam finished',
    next: 'Next',
    noNext: 'Nobody is waiting right now',
    moreWaiting: (n: number) => `and ${n} more waiting`,
    patient: 'Patient',
    jump: 'Jump to',
    title: 'Amounts due',
    hint: 'The visit price and any extras on top. New items are saved to your price list for next time.',
    visit: 'Visit',
    invoice: 'Invoice',
    paid: 'Paid',
    unpaid: 'Unpaid',
    print: 'Print receipt',
    collect: 'Collect',
    total: 'Total due',
    paidSum: 'Paid',
    remaining: 'Remaining',
    newInvoice: 'New invoice',
    extras: 'Extras on a new invoice',
    pick: '— Pick an item —',
    newItem: '+ New item…',
    qty: 'Qty',
    add: 'Add',
    itemName: 'Item name',
    price: 'Price',
    saveToList: 'Save it to my price list',
    remove: 'Remove',
    empty: 'No items on the invoice.',
    method: 'Payment method',
    cash: 'Cash',
    card: 'Card',
    bank_transfer: 'Transfer',
    issue: 'Issue invoice',
    issuePaid: 'Issue and collect',
    saving: 'Saving…',
    failed: 'Something went wrong, please try again',
    needItem: 'Pick an item, or type its name and price',
    manage: 'My price list',
    listEmpty: 'The list is empty. Add a new item and it is saved here.',
    notReady: 'The price list is not switched on yet, but you can still type items by hand.',
    egp: 'EGP',
    otherTools: 'Discount and insurance share are on the Today screen.',
  },
} as const;

const money = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const toNumber = (v: string) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : NaN;
};

export function useExamFlow(bookingId: string, lang: Lang) {
  const [flow, setFlow] = useState<ExamFlowData | null>(null);

  const reload = useCallback(async () => {
    try {
      const res = await fetch(`/api/doctor/consultation/${bookingId}/flow?locale=${lang}`, { cache: 'no-store' });
      if (res.ok) setFlow((await res.json()) as ExamFlowData);
    } catch {
      // The strip and the card simply stay as they were.
    }
  }, [bookingId, lang]);

  useEffect(() => {
    reload();
    // The waiting room changes while the doctor is examining.
    const timer = setInterval(reload, 45_000);
    return () => clearInterval(timer);
  }, [reload]);

  return { flow, reload };
}

// ─── Strip: queue position, next patient, jump bar ──────────────────────────

export interface JumpItem {
  id: string;
  icon: string;
  label: string;
}

export function ExamFlowStrip({
  flow,
  lang,
  items,
  onJump,
}: {
  flow: ExamFlowData | null;
  lang: Lang;
  items: JumpItem[];
  onJump: (id: string) => void;
}) {
  const t = STR[lang];
  const finished = flow?.booking_status === 'completed' || flow?.visit?.status === 'completed';
  const state = finished ? t.done : flow?.visit?.status === 'called' ? t.inRoom : flow?.visit ? t.waiting : null;

  return (
    <div className="sticky top-0 z-10 -mx-2 px-2 py-2 bg-gray-50/95 backdrop-blur space-y-2">
      {flow && (flow.visit || flow.next) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          {flow.visit && (
            <span className="font-semibold text-[#1A2F4A]">
              {t.queueNo} {flow.visit.queue_number}
            </span>
          )}
          {state && (
            <span
              className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                finished ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'
              }`}
            >
              {state}
            </span>
          )}
          <span className="text-gray-500">
            {flow.next ? (
              <>
                {t.next}: <span className="font-semibold text-[#1A2F4A]">#{flow.next.queue_number}</span> ·{' '}
                {flow.next.name ?? t.patient}
                {flow.waiting_count > 1 && <span> ({t.moreWaiting(flow.waiting_count - 1)})</span>}
              </>
            ) : (
              t.noNext
            )}
          </span>
        </div>
      )}
      <nav aria-label={t.jump} className="flex items-center gap-2 overflow-x-auto pb-1">
        <span className="text-xs text-gray-400 shrink-0">{t.jump}</span>
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onJump(item.id)}
            className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-gray-200 text-xs font-medium text-[#1A2F4A] hover:border-teal-400 hover:text-teal-700 transition-colors"
          >
            <span aria-hidden>{item.icon}</span>
            {item.label}
          </button>
        ))}
      </nav>
    </div>
  );
}

// ─── Billing card ───────────────────────────────────────────────────────────

interface DraftLine {
  key: string;
  description: string;
  qty: number;
  unit_price_egp: number;
}

const METHODS = ['cash', 'card', 'bank_transfer'] as const;
type Method = (typeof METHODS)[number];

export function ExamBillingCard({
  bookingId,
  flow,
  lang,
  onChanged,
}: {
  bookingId: string;
  flow: ExamFlowData | null;
  lang: Lang;
  onChanged: () => void;
}) {
  const t = STR[lang];
  const [priceList, setPriceList] = useState<PriceItem[]>([]);
  const [listAvailable, setListAvailable] = useState(true);
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [seeded, setSeeded] = useState(false);
  const [pick, setPick] = useState('');
  const [qty, setQty] = useState('1');
  const [newName, setNewName] = useState('');
  const [newPrice, setNewPrice] = useState('');
  const [saveNew, setSaveNew] = useState(true);
  const [method, setMethod] = useState<Method>('cash');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showList, setShowList] = useState(false);

  const loadList = useCallback(async () => {
    try {
      const res = await fetch(`/api/doctor/price-items?locale=${lang}`, { cache: 'no-store' });
      if (!res.ok) return;
      const json = (await res.json()) as { items?: PriceItem[]; available?: boolean };
      setPriceList(json.items ?? []);
      setListAvailable(json.available !== false);
    } catch {
      // Items can still be typed by hand.
    }
  }, [lang]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  // A visit with nothing billed yet starts with its own price on the invoice.
  useEffect(() => {
    if (!flow || seeded) return;
    setSeeded(true);
    if (flow.invoices.length === 0 && flow.visit_price_egp != null) {
      setLines([
        {
          key: 'visit',
          description: flow.visit_type?.name ?? t.visit,
          qty: 1,
          unit_price_egp: flow.visit_price_egp,
        },
      ]);
    }
  }, [flow, seeded, t.visit]);

  const draftTotal = lines.reduce((s, l) => s + l.qty * l.unit_price_egp, 0);
  const isNew = pick === '__new__';

  async function addLine() {
    setError('');
    const count = Math.min(99, Math.max(1, Math.floor(toNumber(qty)) || 1));
    if (isNew) {
      const name = newName.trim();
      const price = toNumber(newPrice);
      if (!name || !Number.isFinite(price) || price < 0) {
        setError(t.needItem);
        return;
      }
      setLines((prev) => [...prev, { key: `${Date.now()}`, description: name, qty: count, unit_price_egp: price }]);
      if (saveNew && listAvailable) {
        try {
          await fetch('/api/doctor/price-items', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, price_egp: price, locale: lang }),
          });
          loadList();
        } catch {
          // The line is on the invoice either way.
        }
      }
      setNewName('');
      setNewPrice('');
    } else {
      const item = priceList.find((i) => i.id === pick);
      if (!item) {
        setError(t.needItem);
        return;
      }
      setLines((prev) => [...prev, { key: `${Date.now()}`, description: item.name, qty: count, unit_price_egp: item.price_egp }]);
    }
    setPick('');
    setQty('1');
  }

  async function issue(paid: boolean) {
    if (lines.length === 0) {
      setError(t.empty);
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/doctor/invoices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          booking_id: bookingId,
          queue_id: flow?.visit?.queue_id ?? undefined,
          visit_type_id: lines.some((l) => l.key === 'visit') ? flow?.visit_type?.id ?? undefined : undefined,
          line_items: lines.map((l) => ({ description: l.description, qty: l.qty, unit_price_egp: l.unit_price_egp })),
          payment_method: method,
          paid,
          locale: lang,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? t.failed);
        return;
      }
      setLines([]);
      onChanged();
    } catch {
      setError(t.failed);
    } finally {
      setBusy(false);
    }
  }

  async function collect(invoiceId: string) {
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/doctor/invoices/${invoiceId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paid: true, payment_method: method, locale: lang }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) setError(json.error ?? t.failed);
      else onChanged();
    } catch {
      setError(t.failed);
    } finally {
      setBusy(false);
    }
  }

  async function removeFromList(id: string) {
    try {
      await fetch(`/api/doctor/price-items/${id}?locale=${lang}`, { method: 'DELETE' });
    } finally {
      loadList();
    }
  }

  const input =
    'border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 bg-white';
  const invoices = flow?.invoices ?? [];

  return (
    <section id="exam-billing" className="bg-white rounded-2xl shadow-sm border-t-4 border-teal-500 p-6 space-y-4 scroll-mt-28">
      <div>
        <h2 className="text-lg font-bold text-[#1A2F4A]">{t.title}</h2>
        <p className="text-sm text-gray-500 mt-1">{t.hint}</p>
      </div>

      {error && <div className="bg-red-50 text-red-700 rounded-xl p-3 text-sm">{error}</div>}

      {/* What has been billed already */}
      {invoices.map((inv) => {
        const settled = inv.remaining_egp <= 0;
        return (
          <div key={inv.id} className="rounded-xl border border-gray-200 p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-[#1A2F4A]">
                {t.invoice} <span dir="ltr">{inv.invoice_number}</span>
              </p>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                  settled ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'
                }`}
              >
                {settled ? t.paid : t.unpaid}
              </span>
            </div>
            <ul className="text-sm text-gray-700 space-y-1">
              {inv.lines.map((l, i) => (
                <li key={i} className="flex justify-between gap-3">
                  <span>
                    {l.description}
                    {l.qty > 1 && <span className="text-gray-400"> × {l.qty}</span>}
                  </span>
                  <span dir="ltr">{money(l.qty * l.unit_price_egp)}</span>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-100 text-sm">
              <span className="text-gray-600">
                {t.remaining}: <span className="font-semibold text-[#1A2F4A]" dir="ltr">{money(inv.remaining_egp)}</span> {t.egp}
              </span>
              <div className="flex gap-2">
                <Link
                  href={`/${lang}/doctor/invoice/${inv.id}`}
                  target="_blank"
                  className="px-3 py-1.5 rounded-lg border border-gray-300 text-xs font-semibold text-[#1A2F4A] hover:bg-gray-50"
                >
                  🖨 {t.print}
                </Link>
                {!settled && (
                  <button
                    type="button"
                    onClick={() => collect(inv.id)}
                    disabled={busy}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold"
                  >
                    {t.collect}
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })}

      {invoices.length > 0 && flow && (
        <div className="grid grid-cols-3 gap-3 text-center text-sm">
          {(
            [
              [t.total, flow.totals.due_egp],
              [t.paidSum, flow.totals.paid_egp],
              [t.remaining, flow.totals.remaining_egp],
            ] as const
          ).map(([label, value]) => (
            <div key={label} className="rounded-xl bg-gray-50 p-3">
              <p className="text-xs text-gray-500">{label}</p>
              <p className="font-bold text-[#1A2F4A] mt-1" dir="ltr">{money(value)}</p>
            </div>
          ))}
        </div>
      )}

      {/* The invoice being put together */}
      <div className="rounded-xl bg-teal-50/50 border border-teal-100 p-4 space-y-3">
        <p className="text-sm font-semibold text-[#1A2F4A]">{invoices.length > 0 ? t.extras : t.newInvoice}</p>

        {lines.length === 0 ? (
          <p className="text-sm text-gray-500">{t.empty}</p>
        ) : (
          <ul className="space-y-2">
            {lines.map((l) => (
              <li key={l.key} className="flex items-center justify-between gap-3 text-sm bg-white rounded-lg border border-gray-200 px-3 py-2">
                <span className="text-[#1A2F4A]">
                  {l.description}
                  {l.qty > 1 && <span className="text-gray-400"> × {l.qty}</span>}
                </span>
                <span className="flex items-center gap-3">
                  <span dir="ltr" className="font-medium">{money(l.qty * l.unit_price_egp)}</span>
                  <button
                    type="button"
                    onClick={() => setLines((prev) => prev.filter((x) => x.key !== l.key))}
                    className="text-red-500 hover:text-red-700 text-xs"
                    aria-label={t.remove}
                  >
                    ✕
                  </button>
                </span>
              </li>
            ))}
            <li className="flex justify-between text-sm font-bold text-[#1A2F4A] px-3">
              <span>{t.total}</span>
              <span>
                <span dir="ltr">{money(draftTotal)}</span> {t.egp}
              </span>
            </li>
          </ul>
        )}

        <div className="flex flex-wrap items-end gap-2">
          <select value={pick} onChange={(e) => setPick(e.target.value)} className={`${input} flex-1 min-w-[12rem]`}>
            <option value="">{t.pick}</option>
            {priceList.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name} — {money(i.price_egp)} {t.egp}
              </option>
            ))}
            <option value="__new__">{t.newItem}</option>
          </select>
          <input
            type="number"
            min={1}
            max={99}
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            aria-label={t.qty}
            className={`${input} w-20`}
          />
          <button
            type="button"
            onClick={addLine}
            disabled={!pick}
            className="px-4 py-2 rounded-lg bg-[#1A2F4A] hover:bg-[#24405f] disabled:opacity-40 text-white text-sm font-semibold"
          >
            {t.add}
          </button>
        </div>

        {isNew && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={t.itemName}
              maxLength={120}
              className={`${input} flex-1 min-w-[12rem]`}
            />
            <input
              type="number"
              min={0}
              value={newPrice}
              onChange={(e) => setNewPrice(e.target.value)}
              placeholder={t.price}
              className={`${input} w-28`}
            />
            {listAvailable && (
              <label className="flex items-center gap-2 text-xs text-gray-600">
                <input type="checkbox" checked={saveNew} onChange={(e) => setSaveNew(e.target.checked)} />
                {t.saveToList}
              </label>
            )}
          </div>
        )}

        {!listAvailable && <p className="text-xs text-amber-700">{t.notReady}</p>}

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-teal-100">
          <label className="text-xs text-gray-600">{t.method}</label>
          <select value={method} onChange={(e) => setMethod(e.target.value as Method)} className={input}>
            {METHODS.map((m) => (
              <option key={m} value={m}>
                {t[m]}
              </option>
            ))}
          </select>
          <span className="flex-1" />
          <button
            type="button"
            onClick={() => issue(false)}
            disabled={busy || lines.length === 0}
            className="px-4 py-2 rounded-lg border border-teal-600 text-teal-700 hover:bg-teal-50 disabled:opacity-40 text-sm font-semibold"
          >
            {busy ? t.saving : t.issue}
          </button>
          <button
            type="button"
            onClick={() => issue(true)}
            disabled={busy || lines.length === 0}
            className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-40 text-white text-sm font-semibold"
          >
            {busy ? t.saving : t.issuePaid}
          </button>
        </div>
        <p className="text-xs text-gray-400">{t.otherTools}</p>
      </div>

      {/* The saved list itself */}
      {listAvailable && (
        <div>
          <button type="button" onClick={() => setShowList((v) => !v)} className="text-sm font-medium text-teal-700 hover:text-teal-800">
            {showList ? '▾' : '▸'} {t.manage} ({priceList.length})
          </button>
          {showList &&
            (priceList.length === 0 ? (
              <p className="text-sm text-gray-500 mt-2">{t.listEmpty}</p>
            ) : (
              <ul className="mt-2 divide-y divide-gray-100 text-sm">
                {priceList.map((i) => (
                  <li key={i.id} className="flex items-center justify-between py-2">
                    <span>{i.name}</span>
                    <span className="flex items-center gap-3">
                      <span dir="ltr">{money(i.price_egp)}</span>
                      <button type="button" onClick={() => removeFromList(i.id)} className="text-red-500 hover:text-red-700 text-xs">
                        {t.remove}
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            ))}
        </div>
      )}
    </section>
  );
}
