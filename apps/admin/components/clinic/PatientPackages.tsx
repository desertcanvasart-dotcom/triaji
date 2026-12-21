'use client';

import { useCallback, useEffect, useState } from 'react';
import Modal from '@/components/ui/Modal';
import { showToast } from '@/components/ui/Toast';
import { PAYMENT_METHODS, type DayRow } from '@/lib/clinic/day';
import type { ClinicPackage, PatientPackage } from '@/lib/clinic/packages';

interface PatientPackagesProps {
  row: DayRow;
  doctorId: string;
  onClose: () => void;
  onChanged: () => void;
}

const money = (n: number) =>
  n.toLocaleString('ar-EG-u-nu-latn', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

/** A patient's packages: use a session for today's visit, or sell them a new one. */
export default function PatientPackages({ row, doctorId, onClose, onChanged }: PatientPackagesProps) {
  const phone = row.patient_phone ?? '';
  const [catalogue, setCatalogue] = useState<ClinicPackage[]>([]);
  const [owned, setOwned] = useState<PatientPackage[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sellId, setSellId] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('cash');

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/day/packages?phone=${encodeURIComponent(phone)}`, { cache: 'no-store' });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(j.error || 'تعذّر تحميل الباقات');
        return;
      }
      setCatalogue(j.catalogue ?? []);
      setOwned(j.packages ?? []);
      setError('');
    } catch {
      setError('تعذّر الاتصال');
    }
  }, [phone]);

  useEffect(() => {
    void load();
  }, [load]);

  const call = async (url: string, method: 'POST' | 'DELETE', body: unknown, ok: (j: Record<string, unknown>) => string) => {
    setBusy(true);
    try {
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: body == null ? undefined : JSON.stringify(body),
      });
      const j = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) {
        showToast((j.error as string) || 'حدث خطأ', 'error');
        return false;
      }
      showToast(ok(j), 'success');
      onChanged();
      await load();
      return true;
    } catch {
      showToast('تعذّر الاتصال', 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const drawSession = (p: PatientPackage) =>
    call(
      '/api/admin/day/packages/use',
      'POST',
      { patient_package_id: p.id, queue_entry_id: row.queue_entry_id, booking_id: row.queue_entry_id ? null : row.booking_id },
      (j) => `اتحسبت الجلسة ${j.sessions_used} من ${j.sessions_total}`,
    );

  const undo = () =>
    row.package_session &&
    call(`/api/admin/day/packages/use?session_id=${row.package_session.id}`, 'DELETE', null, () => 'اتلغى حساب الجلسة ورجعت للباقة');

  const selected = catalogue.find((c) => c.id === sellId) ?? null;

  const sell = async () => {
    if (!selected) return;
    const ok = await call(
      '/api/admin/day/packages',
      'POST',
      {
        package_id: selected.id,
        doctor_id: doctorId,
        patient_phone: phone,
        patient_name: row.patient_name,
        patient_id: row.patient_id,
        amount_egp: amount === '' ? 0 : Number(amount),
        payment_method: method,
      },
      () => `اتباعت باقة «${selected.name}»`,
    );
    if (ok) {
      setSellId('');
      setAmount('');
    }
  };

  const paidNow = amount === '' ? 0 : Number(amount);

  return (
    <Modal open onClose={onClose} title={`باقات ${row.patient_name}`} maxWidth="max-w-lg">
      <div dir="rtl" className="space-y-4 text-sm">
        <p className="text-xs text-gray-400" dir="ltr">{phone}</p>
        {error && <p className="text-red-700">{error}</p>}

        {row.package_session && (
          <div className="flex items-center justify-between gap-3 rounded-lg bg-indigo-50 px-3 py-2">
            <p className="text-indigo-900">
              زيارة النهارده محسوبة من «{row.package_session.name}» — جلسة {row.package_session.number} من {row.package_session.total}
            </p>
            <button type="button" onClick={() => void undo()} disabled={busy} className="shrink-0 rounded-md border border-indigo-300 px-2.5 py-1 text-xs font-medium text-indigo-800 hover:bg-indigo-100 disabled:opacity-50">
              إلغاء الحساب
            </button>
          </div>
        )}

        <div>
          <h3 className="mb-1.5 font-semibold text-gray-900">باقات المريض</h3>
          {!owned && !error && <div className="h-12 animate-pulse rounded-lg bg-gray-100" />}
          {owned && owned.length === 0 && <p className="text-gray-500">المريض ما اشتراش باقات قبل كده.</p>}
          {owned && owned.length > 0 && (
            <ul className="divide-y divide-gray-100">
              {owned.map((p) => {
                const canUse = p.status === 'active' && !p.expired && p.sessions_left > 0;
                return (
                  <li key={p.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div>
                      <p className="font-medium text-gray-900">{p.name}</p>
                      <p className="text-xs text-gray-500">
                        استخدم {p.sessions_used} من {p.sessions_total}
                        {p.expires_on ? ` · صالحة لحد ${p.expires_on}` : ''}
                      </p>
                    </div>
                    {canUse ? (
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-indigo-700">باقي {p.sessions_left}</span>
                        {!row.package_session && !row.invoice && (
                          <button type="button" onClick={() => void drawSession(p)} disabled={busy} className="rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50">
                            احسب جلسة النهارده
                          </button>
                        )}
                      </div>
                    ) : (
                      <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">
                        {p.expired ? 'انتهت صلاحيتها' : p.status === 'cancelled' ? 'ملغية' : 'خلصت'}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="rounded-lg border border-gray-200 p-3">
          <h3 className="mb-2 font-semibold text-gray-900">بيع باقة جديدة</h3>
          {catalogue.length === 0 ? (
            <p className="text-gray-500">العيادة لسه ما ضافتش باقات. صاحب العيادة يضيفها من «الباقات والخصومات».</p>
          ) : (
            <div className="space-y-2">
              <select
                value={sellId}
                onChange={(e) => {
                  setSellId(e.target.value);
                  const c = catalogue.find((x) => x.id === e.target.value);
                  setAmount(c ? String(c.price_egp) : '');
                }}
                aria-label="الباقة"
                className="w-full rounded-md border border-gray-300 bg-white px-2 py-2 text-sm"
              >
                <option value="">اختار الباقة…</option>
                {catalogue.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} — {c.sessions_count} جلسة — {money(c.price_egp)} ج.م
                  </option>
                ))}
              </select>
              {selected && (
                <>
                  {selected.description && <p className="text-xs text-gray-500">{selected.description}</p>}
                  <div className="flex flex-wrap items-end gap-2">
                    <label className="text-[11px] text-gray-500">
                      المدفوع دلوقتي (من {money(selected.price_egp)})
                      <input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="any"
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        className="block w-28 rounded-md border border-gray-300 px-2 py-1.5 text-sm text-gray-900"
                        dir="ltr"
                      />
                    </label>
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
                      onClick={() => void sell()}
                      disabled={busy || !(paidNow >= 0) || paidNow > selected.price_egp}
                      className="rounded-md bg-green-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-green-700 disabled:opacity-50"
                    >
                      {busy ? 'جاري البيع…' : 'بيع الباقة'}
                    </button>
                  </div>
                  {paidNow < selected.price_egp && (
                    <p className="text-xs text-orange-700">
                      الباقي {money(selected.price_egp - paidNow)} ج.م هيتسجّل على حساب المريض.
                    </p>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
