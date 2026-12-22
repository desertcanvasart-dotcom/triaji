'use client';

import { useRef, useState } from 'react';
import type { InvoiceOptions, ProviderKind } from '@/lib/billing/provider-invoices';
import { INVOICE_PROBLEMS, MAX_LINES, checkInvoice, invoiceTotals } from '@triaji/shared/lib/billing/provider-invoice';
import { showToast } from '@/components/ui/Toast';
import { COLLECT_METHODS, METHOD_LABELS, egp, inputClass, invoiceRequest } from './provider-ui';

interface Line {
  key: number;
  description: string;
  qty: string;
  price: string;
}

/** New invoice, from an order (or prescription) or for someone at the counter. */
export default function ProviderInvoiceForm({
  kind,
  options,
  onSaved,
}: {
  kind: ProviderKind;
  options: InvoiceOptions;
  onSaved: () => void;
}) {
  const nextKey = useRef(1);
  const line = (description = '', price: number | null = null): Line => ({
    key: nextKey.current++,
    description,
    qty: '1',
    price: price == null ? '' : String(price),
  });

  const [orderId, setOrderId] = useState('');
  const [patient, setPatient] = useState('');
  const [lines, setLines] = useState<Line[]>([{ key: 0, description: '', qty: '1', price: '' }]);
  const [discount, setDiscount] = useState('');
  const [insurance, setInsurance] = useState('');
  const [notes, setNotes] = useState('');
  const [collect, setCollect] = useState<string>('later');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const lab = kind === 'lab';
  const order = options.orders.find((o) => o.id === orderId) ?? null;

  function pickOrder(id: string) {
    setOrderId(id);
    const o = options.orders.find((x) => x.id === id);
    if (!o) return;
    setPatient(o.patient_name);
    setLines(o.lines.length ? o.lines.map((l) => line(l.description, l.unit_price_egp)) : [line()]);
  }

  const change = (key: number, patch: Partial<Line>) =>
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  /** Picking a name from the price list fills an empty price. */
  function describe(l: Line, description: string) {
    const hit = options.prices.find((p) => p.name === description);
    change(l.key, { description, ...(hit?.price != null && !l.price ? { price: String(hit.price) } : {}) });
  }

  const body = lines.map((l) => ({ description: l.description, qty: Number(l.qty), unit_price_egp: l.price }));
  const checked = checkInvoice({ lines: body, discount, insurance });
  const totals = checked.ok
    ? checked.totals
    : invoiceTotals(
        body.map((l) => ({ description: '', qty: l.qty || 0, unit_price_egp: Number(l.unit_price_egp) || 0 })),
        Number(discount) || 0,
        Number(insurance) || 0,
      );
  const settled = checked.ok && totals.patientPays === 0;
  const missing = !patient.trim() ? 'اكتب اسم المريض.' : checked.ok ? '' : INVOICE_PROBLEMS[checked.problem];

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (missing || saving) return;
    setSaving(true);
    setError('');
    try {
      await invoiceRequest(kind, '', 'POST', {
        routing_id: orderId || null,
        patient_name: patient,
        lines: body,
        discount_egp: discount,
        insurance_covered: insurance,
        notes,
        collect: collect === 'later' || settled ? null : collect,
      });
      showToast('الفاتورة اتعملت', 'success');
      onSaved();
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  const label = 'mb-1 block text-sm font-medium text-gray-800';

  return (
    <form onSubmit={save} className="space-y-5" dir="rtl">
      {options.orders.length > 0 && (
        <label className="block">
          <span className={label}>{lab ? 'طلب من دكتور (اختياري)' : 'روشتة (اختياري)'}</span>
          <select value={orderId} onChange={(e) => pickOrder(e.target.value)} className={inputClass}>
            <option value="">{lab ? 'من غير طلب' : 'من غير روشتة'}</option>
            {options.orders.map((o) => (
              <option key={o.id} value={o.id}>
                {o.patient_name} · {o.date}
                {o.doctor_name ? ` · ${o.doctor_name}` : ''}
              </option>
            ))}
          </select>
        </label>
      )}

      <label className="block">
        <span className={label}>اسم المريض</span>
        <input
          value={patient}
          onChange={(e) => setPatient(e.target.value)}
          disabled={!!order?.patient_name}
          maxLength={120}
          className={inputClass}
        />
      </label>

      <fieldset>
        <legend className={label}>البنود</legend>
        <datalist id="provider-prices">
          {options.prices.map((p, i) => (
            <option key={i} value={p.name} />
          ))}
        </datalist>
        <div className="space-y-3">
          {lines.map((l, i) => (
            <div key={l.key} className="grid grid-cols-[1fr_1fr_auto] items-center gap-2 sm:grid-cols-[1fr_5rem_7rem_auto]">
              <input
                list="provider-prices"
                aria-label={`اسم البند ${i + 1}`}
                value={l.description}
                onChange={(e) => describe(l, e.target.value)}
                placeholder={lab ? 'اسم التحليل أو الأشعة' : 'اسم الدواء'}
                maxLength={200}
                className={`${inputClass} col-span-3 sm:col-span-1`}
              />
              <input
                type="number"
                inputMode="numeric"
                min={1}
                step={1}
                aria-label={`عدد البند ${i + 1}`}
                placeholder="العدد"
                value={l.qty}
                onChange={(e) => change(l.key, { qty: e.target.value })}
                className={inputClass}
              />
              <input
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                aria-label={`سعر البند ${i + 1}`}
                placeholder="السعر"
                value={l.price}
                onChange={(e) => change(l.key, { price: e.target.value })}
                className={inputClass}
              />
              <button
                type="button"
                aria-label={`حذف البند ${i + 1}`}
                disabled={lines.length === 1}
                onClick={() => setLines((prev) => prev.filter((x) => x.key !== l.key))}
                className="h-9 w-9 rounded-lg text-lg text-rose-700 hover:bg-rose-50 disabled:opacity-30"
              >
                ×
              </button>
            </div>
          ))}
        </div>
        {lines.length < MAX_LINES && (
          <button type="button" onClick={() => setLines((p) => [...p, line()])} className="mt-2 text-sm font-medium text-teal-700 hover:text-teal-800">
            ➕ إضافة بند
          </button>
        )}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className={label}>الخصم (ج.م)</span>
          <input type="number" inputMode="decimal" min={0} step="0.01" value={discount} onChange={(e) => setDiscount(e.target.value)} className={inputClass} />
        </label>
        <label className="block">
          <span className={label}>على التأمين (ج.م)</span>
          <input type="number" inputMode="decimal" min={0} step="0.01" value={insurance} onChange={(e) => setInsurance(e.target.value)} className={inputClass} />
        </label>
      </div>

      <label className="block">
        <span className={label}>ملاحظات (اختياري)</span>
        <input value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} className={inputClass} />
      </label>

      <div className="flex items-center justify-between rounded-xl bg-teal-50 px-4 py-3 text-teal-900">
        <span className="text-sm">الإجمالي {egp(totals.subtotal)}</span>
        <span className="font-bold">المريض يدفع {egp(Math.max(0, totals.patientPays))}</span>
      </div>

      {!settled && (
        <fieldset>
          <legend className={label}>الدفع</legend>
          <div className="flex flex-wrap gap-2">
            {['later', ...COLLECT_METHODS].map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={collect === m}
                onClick={() => setCollect(m)}
                className={`rounded-lg px-4 py-2 text-sm font-medium ${collect === m ? 'bg-teal-600 text-white' : 'bg-gray-100 text-gray-800 hover:bg-gray-200'}`}
              >
                {m === 'later' ? 'لسه ما دفعش' : `دفع ${METHOD_LABELS[m]}`}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      {error && (
        <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={!!missing || saving}
          className="rounded-lg bg-teal-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-teal-700 disabled:opacity-50"
        >
          {saving ? 'جاري الحفظ...' : 'إصدار الفاتورة'}
        </button>
        {missing && <span className="text-sm text-gray-600">{missing}</span>}
      </div>
    </form>
  );
}
