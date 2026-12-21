'use client';

import { useCallback, useEffect, useState } from 'react';
import Modal from '@/components/ui/Modal';
import { showToast } from '@/components/ui/Toast';
import { PAYMENT_METHODS } from '@/lib/clinic/day';
import type { OpenInvoice } from '@/lib/clinic/balances';

interface PatientBalanceProps {
  name: string;
  phone: string;
  /** Today's own invoice is collected on its row, so it is left out here. */
  excludeInvoiceId: string | null;
  canCollect: boolean;
  onClose: () => void;
  onChanged: () => void;
}

const money = (n: number) =>
  n.toLocaleString('ar-EG-u-nu-latn', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

/** What a patient still owes from earlier visits, with a way to take it. */
export default function PatientBalance({ name, phone, excludeInvoiceId, canCollect, onClose, onChanged }: PatientBalanceProps) {
  const [invoices, setInvoices] = useState<OpenInvoice[] | null>(null);
  const [error, setError] = useState('');
  const [payingId, setPayingId] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('cash');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/day/balance?phone=${encodeURIComponent(phone)}`, { cache: 'no-store' });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(j.error || 'تعذّر تحميل الحساب');
        return;
      }
      setInvoices(((j.invoices ?? []) as OpenInvoice[]).filter((i) => i.id !== excludeInvoiceId));
      setError('');
    } catch {
      setError('تعذّر الاتصال');
    }
  }, [phone, excludeInvoiceId]);

  useEffect(() => {
    void load();
  }, [load]);

  const pay = async (inv: OpenInvoice) => {
    setBusy(true);
    try {
      const res = await fetch('/api/admin/day/collect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ invoice_id: inv.id, amount_egp: Number(amount), payment_method: method }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(j.error || 'حدث خطأ', 'error');
        return;
      }
      showToast(`تم تحصيل ${money(Number(amount))} ج.م`, 'success');
      setPayingId(null);
      onChanged();
      await load();
    } catch {
      showToast('تعذّر الاتصال', 'error');
    } finally {
      setBusy(false);
    }
  };

  const total = (invoices ?? []).reduce((sum, i) => sum + i.remaining_egp, 0);

  return (
    <Modal open onClose={onClose} title={`حساب ${name}`} maxWidth="max-w-lg">
      <div dir="rtl" className="space-y-3 text-sm">
        <p className="text-xs text-gray-400" dir="ltr">{phone}</p>
        {error && <p className="text-rose-700">{error}</p>}
        {!invoices && !error && <div className="h-16 animate-pulse rounded-lg bg-gray-100" />}
        {invoices && invoices.length === 0 && <p className="py-4 text-center text-gray-500">مفيش متأخرات على المريض.</p>}
        {invoices && invoices.length > 0 && (
          <>
            <p className="rounded-lg bg-orange-50 px-3 py-2 font-semibold text-orange-800">
              إجمالي المتأخرات: {money(total)} ج.م
            </p>
            <ul className="divide-y divide-gray-100">
              {invoices.map((inv) => (
                <li key={inv.id} className="py-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="font-medium text-gray-900" dir="ltr">{inv.invoice_date}</p>
                      <p className="text-xs text-gray-500">
                        {inv.invoice_number ? `${inv.invoice_number} · ` : ''}
                        مدفوع {money(inv.paid_egp)} من {money(inv.due_egp)} ج.م
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-orange-700">الباقي {money(inv.remaining_egp)}</span>
                      {canCollect && payingId !== inv.id && (
                        <button
                          type="button"
                          onClick={() => { setPayingId(inv.id); setAmount(String(inv.remaining_egp)); setMethod('cash'); }}
                          className="rounded-md border border-green-300 px-2.5 py-1 text-xs font-medium text-green-700 hover:bg-green-50"
                        >
                          تحصيل
                        </button>
                      )}
                    </div>
                  </div>
                  {payingId === inv.id && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="any"
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        aria-label="المبلغ"
                        className="w-24 rounded-md border border-gray-300 px-2 py-1.5 text-sm"
                        dir="ltr"
                      />
                      <select
                        value={method}
                        onChange={(e) => setMethod(e.target.value)}
                        aria-label="طريقة الدفع"
                        className="rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm"
                      >
                        {PAYMENT_METHODS.map((m) => <option key={m.code} value={m.code}>{m.ar}</option>)}
                      </select>
                      <button
                        type="button"
                        onClick={() => void pay(inv)}
                        disabled={busy || !(Number(amount) > 0) || Number(amount) > inv.remaining_egp}
                        className="rounded-md bg-green-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-green-700 disabled:opacity-50"
                      >
                        {busy ? 'جاري التحصيل…' : 'تأكيد'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPayingId(null)}
                        disabled={busy}
                        className="rounded-md border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                      >
                        رجوع
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </Modal>
  );
}
