'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { showToast } from '@/components/ui/Toast';
import { PAYMENT_METHODS, type DayResponse, type DayRow, type DayRowStatus } from '@/lib/clinic/day';
import { CANCELLED_BY_LABEL, cancelReasonLabel, type CancelledBy } from '@triaji/shared/constants/cancellation';
import AppointmentActions from './AppointmentActions';
import PatientBalance from './PatientBalance';
import PatientPackages from './PatientPackages';
import FastAddForm from './FastAddForm';
import ClinicPicker from './ClinicPicker';
import { usePanelPlace } from '@/lib/clinic/use-panel-place';
import PageHeader from '@/components/ui/PageHeader';

interface DayViewProps {
  tenantId: string;
  doctors: Array<{ id: string; name_ar: string }>;
  bookingMode: string; // 'walk_in_only' | 'slots_only' | 'both'
}

const STATUS: Record<DayRowStatus, { label: string; className: string }> = {
  booked: { label: 'حجز — لسه موصلش', className: 'bg-slate-100 text-slate-700' },
  waiting: { label: 'في الانتظار', className: 'bg-amber-100 text-amber-800' },
  called: { label: 'عند الدكتور', className: 'bg-teal-100 text-teal-800' },
  completed: { label: 'خلص الكشف', className: 'bg-green-100 text-green-700' },
  no_show: { label: 'لم يحضر', className: 'bg-gray-100 text-gray-600' },
  cancelled: { label: 'ملغي', className: 'bg-rose-100 text-rose-600' },
  left: { label: 'مشي', className: 'bg-gray-100 text-gray-600' },
  skipped: { label: 'اتخطّى', className: 'bg-gray-100 text-gray-600' },
};

const REFRESH_MS = 15_000;

const money = (n: number) =>
  n.toLocaleString('ar-EG-u-nu-latn', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

/** "14:35" → "2:35 م" (Latin digits, like the counters and phone numbers beside it) */
function clock(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  if (h == null || m == null || Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  return new Date(Date.UTC(2000, 0, 1, h, m)).toLocaleTimeString('ar-EG-u-nu-latn', {
    timeZone: 'UTC',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export default function DayView({ tenantId, doctors, bookingMode }: DayViewProps) {
  const [doctorId, setDoctorId] = useState(doctors[0]?.id ?? '');
  const [loaded, setData] = useState<DayResponse | null>(null);
  const [error, setError] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [collectKey, setCollectKey] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [due, setDue] = useState('');
  const [balanceFor, setBalanceFor] = useState<DayRow | null>(null);
  const [packagesForKey, setPackagesForKey] = useState<string | null>(null);
  const [discount, setDiscount] = useState('');
  const [discountReason, setDiscountReason] = useState('');
  const [method, setMethod] = useState('cash');
  const [showAdd, setShowAdd] = useState(false);
  const requestId = useRef(0);
  // The clinic this desk is at, for a doctor with several.
  const [placeId, choosePlace] = usePanelPlace(doctorId);
  // Just switched clinic: never show one clinic's patients under the other's name.
  const switching = !!loaded && loaded.location_id !== placeId && loaded.places.some((p) => p.id === placeId);
  const data = switching ? null : loaded;

  const load = useCallback(async () => {
    if (!doctorId) return;
    const id = ++requestId.current;
    try {
      const res = await fetch(`/api/admin/day?doctor_id=${doctorId}&location=${encodeURIComponent(placeId ?? '')}`, { cache: 'no-store' });
      if (id !== requestId.current) return; // a newer request (other doctor) is in flight
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        setError(j.error || 'تعذّر تحميل اليوم');
        return;
      }
      const next = (await res.json()) as DayResponse;
      if (id !== requestId.current) return;
      setData(next);
      setError('');
    } catch {
      if (id === requestId.current) setError('تعذّر الاتصال');
    }
  }, [doctorId, placeId]);

  useEffect(() => setData(null), [doctorId]);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  /** Run one row action, then reload the list. */
  const act = useCallback(
    async (key: string, url: string, method: 'POST' | 'PUT', body: unknown, done?: (j: Record<string, unknown>) => string) => {
      setBusyKey(key);
      try {
        const res = await fetch(url, {
          method,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        const j = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        if (!res.ok) {
          showToast((j.message as string) || (j.error as string) || 'حدث خطأ', 'error');
          return false;
        }
        if (done) showToast(done(j), 'success');
        return true;
      } catch {
        showToast('تعذّر الاتصال', 'error');
        return false;
      } finally {
        setBusyKey(null);
        await load();
      }
    },
    [load],
  );

  const setQueueStatus = (row: DayRow, status: string) =>
    act(row.key, `/api/admin/queue/${row.queue_entry_id}`, 'PUT', { status });

  const callNext = () =>
    act('call-next', '/api/admin/queue/call-next', 'POST', { doctor_id: doctorId, location_id: data?.location_id ?? undefined }, (j) => {
      const entry = j.entry as { queue_number?: number } | undefined;
      return `تم استدعاء المريض رقم ${entry?.queue_number ?? ''}`;
    });

  const checkIn = (row: DayRow) =>
    act(row.key, '/api/admin/queue/check-in', 'POST', { booking_id: row.booking_id }, (j) => `اتسجّل الحضور — رقم ${j.queueNumber ?? ''}`);

  /** A visit that already has an invoice only takes a payment; a new one also sets what is due. */
  const hasInvoice = (row: DayRow) => Boolean(row.invoice && row.invoice.status !== 'draft');

  const openCollect = (row: DayRow) => {
    setCollectKey(row.key);
    if (hasInvoice(row) && row.invoice) {
      setDue(String(row.invoice.amount_egp));
      setAmount(String(row.invoice.remaining_egp));
    } else {
      const expected = row.expected_egp != null ? String(row.expected_egp) : '';
      setDue(expected);
      setAmount(expected);
    }
    setMethod('cash');
    setDiscount('');
    setDiscountReason('');
  };

  const collect = async (row: DayRow) => {
    const ok = await act(
      row.key,
      '/api/admin/day/collect',
      'POST',
      {
        queue_entry_id: row.queue_entry_id,
        booking_id: row.queue_entry_id ? null : row.booking_id,
        amount_egp: Number(amount),
        due_egp: hasInvoice(row) ? undefined : Number(due),
        discount_egp: hasInvoice(row) || discount === '' ? undefined : Number(discount),
        discount_reason: hasInvoice(row) || discount === '' ? undefined : discountReason,
        payment_method: method,
      },
      (j) => {
        const inv = j.invoice as { remaining_egp?: number } | undefined;
        const left = inv?.remaining_egp ?? 0;
        return left > 0
          ? `تم تحصيل ${money(Number(amount))} ج.م — الباقي ${money(left)} ج.م`
          : `تم تحصيل ${money(Number(amount))} ج.م`;
      },
    );
    if (ok) setCollectKey(null);
  };

  if (!doctorId) {
    return (
      <div className="text-center py-20">
        <span className="text-4xl mb-3 block">⚕️</span>
        <p className="text-gray-500">لا يوجد أطباء مسجلين</p>
      </div>
    );
  }

  const rows = data?.rows ?? [];
  const can = data?.can ?? { queue: false, collect: false, appointments: false };
  const current = rows.find((r) => r.status === 'called') ?? null;
  const waiting = rows.filter((r) => r.status === 'waiting');
  const summary = data?.summary;
  const showFastAdd = bookingMode !== 'slots_only' && can.queue;
  // Read from the fresh list, so the window follows each reload.
  const packagesRow = packagesForKey ? (rows.find((r) => r.key === packagesForKey) ?? null) : null;
  const discountValue = discount === '' ? 0 : Number(discount);
  const dueAfterDiscount = Math.round((Number(due) - discountValue) * 100) / 100;

  return (
    <div className="space-y-4">
      <PageHeader
        className="!mb-0"
        icon="🗓️"
        title="يوم العيادة"
        subtitle={data ? <span dir="ltr">{data.date}</span> : undefined}
        action={
          showFastAdd ? (
            <button type="button" onClick={() => setShowAdd((v) => !v)} className="rounded-xl bg-white px-4 py-2 text-sm font-semibold text-teal-700 shadow-sm hover:bg-teal-50">
              {showAdd ? 'إغلاق' : '+ مريض بدون حجز'}
            </button>
          ) : undefined
        }
      />

      {doctors.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {doctors.map((doc) => (
            <button
              key={doc.id}
              type="button"
              onClick={() => { setCollectKey(null); setDoctorId(doc.id); }}
              className={`flex-shrink-0 px-4 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                doctorId === doc.id
                  ? 'bg-teal-600 text-white shadow-sm'
                  : 'bg-white text-gray-700 border border-gray-200 hover:bg-gray-50'
              }`}
            >
              {doc.name_ar}
            </button>
          ))}
        </div>
      )}

      <ClinicPicker
        places={loaded?.places ?? []}
        value={switching ? placeId : (loaded?.location_id ?? null)}
        waiting={loaded?.waiting_by_place ?? {}}
        onChange={(id) => { setCollectKey(null); choosePlace(id); }}
      />

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 text-sm rounded-lg px-4 py-2.5">{error}</div>
      )}

      {showAdd && showFastAdd && (
        <FastAddForm
          doctorId={doctorId}
          tenantId={tenantId}
          locationId={data?.location_id ?? null}
          onAdded={() => { setShowAdd(false); void load(); }}
        />
      )}

      {/* Who is with the doctor, and who is next */}
      <div className="grid gap-3 lg:grid-cols-3">
        <div className="lg:col-span-1 rounded-xl border-2 border-amber-300 bg-amber-50 p-4">
          <p className="text-xs font-semibold text-amber-800 mb-1">عند الدكتور دلوقتي</p>
          {current ? (
            <>
              <p className="text-3xl font-bold text-amber-700" dir="ltr">#{current.queue_number}</p>
              <p className="text-sm font-medium text-gray-900 truncate">{current.patient_name}</p>
            </>
          ) : (
            <p className="text-sm text-gray-500 py-3">مفيش حد عند الدكتور</p>
          )}
          {can.queue && (
            <button
              type="button"
              onClick={() => void callNext()}
              disabled={busyKey !== null || waiting.length === 0}
              className="mt-3 w-full rounded-lg bg-amber-500 px-3 py-2 text-sm font-semibold text-white hover:bg-amber-600 disabled:opacity-50"
            >
              نداء المريض التالي
            </button>
          )}
        </div>
        <div className="lg:col-span-2 grid gap-3 sm:grid-cols-2">
          {[0, 1].map((i) => {
            const r = waiting[i];
            return (
              <div key={i} className="rounded-2xl bg-white p-4 shadow-card">
                <p className="text-xs font-semibold text-gray-500 mb-1">{i === 0 ? 'المريض التالي' : 'اللي بعده'}</p>
                {r ? (
                  <>
                    <p className="text-xl font-bold text-gray-800" dir="ltr">#{r.queue_number}</p>
                    <p className="text-sm text-gray-900 truncate">{r.patient_name}</p>
                  </>
                ) : (
                  <p className="text-sm text-gray-400 py-2">—</p>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Counters */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: 'إجمالي اليوم', value: summary?.total, className: 'text-gray-900' },
          { label: 'حجوزات لسه موصلتش', value: summary?.booked, className: 'text-slate-700' },
          { label: 'في الانتظار', value: summary?.waiting, className: 'text-amber-700' },
          { label: 'خلصوا', value: summary?.completed, className: 'text-green-700' },
          { label: 'ملغي / لم يحضر', value: summary?.cancelled, className: 'text-rose-600' },
          { label: 'المحصّل النهارده (ج.م)', value: summary ? money(summary.collected_egp) : undefined, className: 'text-teal-700' },
        ].map((c) => (
          <div key={c.label} className="rounded-2xl bg-white p-3 shadow-card">
            <p className="text-xs text-gray-500">{c.label}</p>
            <p className={`text-2xl font-bold ${c.className}`}>{c.value ?? '—'}</p>
          </div>
        ))}
      </div>

      {summary && summary.unpaid_completed > 0 && (
        <div className="rounded-lg border border-orange-200 bg-orange-50 px-4 py-2.5 text-sm text-orange-800">
          {summary.unpaid_completed === 1
            ? 'في مريض خلص الكشف ولسه ما دفعش كل اللي عليه.'
            : `في ${summary.unpaid_completed} مرضى خلصوا الكشف ولسه ما دفعوش كل اللي عليهم.`}
        </div>
      )}

      {/* The day */}
      <div className="rounded-2xl bg-white overflow-x-auto shadow-card">
        {!data ? (
          <div className="animate-pulse space-y-2 p-4">
            {[1, 2, 3, 4].map((i) => <div key={i} className="h-12 rounded-lg bg-gray-100" />)}
          </div>
        ) : rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-gray-400">مفيش مرضى النهارده لسه</p>
        ) : (
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-gray-200 text-xs text-gray-500">
                <th className="px-3 py-2.5 text-start font-medium w-14">الدور</th>
                <th className="px-3 py-2.5 text-start font-medium">المريض</th>
                <th className="px-3 py-2.5 text-start font-medium w-24">الوقت</th>
                <th className="px-3 py-2.5 text-start font-medium w-40">الحالة</th>
                <th className="px-3 py-2.5 text-start font-medium w-56">المبلغ</th>
                <th className="px-3 py-2.5 text-start font-medium w-56">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {rows.map((row) => {
                const st = STATUS[row.status];
                const busy = busyKey === row.key;
                const paid = row.invoice?.status === 'paid';
                const closed = row.status === 'cancelled' || row.status === 'no_show';
                return (
                  <tr key={row.key} className={row.status === 'called' ? 'bg-amber-50/60' : closed ? 'opacity-60' : ''}>
                    <td className="px-3 py-3 font-bold text-gray-700" dir="ltr">
                      {row.queue_number != null ? `#${row.queue_number}` : '—'}
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-medium text-gray-900">{row.patient_name}</p>
                      {row.patient_phone && <p className="text-xs text-gray-400" dir="ltr">{row.patient_phone}</p>}
                      {row.package_session ? (
                        <p className="text-xs font-medium text-teal-700">
                          🎁 {row.package_session.name} — جلسة {row.package_session.number} من {row.package_session.total}
                        </p>
                      ) : (
                        row.packages.map((p) => (
                          <p key={p.id} className="text-xs text-teal-700">
                            🎁 {p.name} — باقي {p.sessions_left} من {p.sessions_total}
                          </p>
                        ))
                      )}
                      {row.balance_before_egp > 0 && (
                        <button
                          type="button"
                          onClick={() => setBalanceFor(row)}
                          className="mt-0.5 block text-xs font-medium text-orange-700 underline decoration-dotted hover:text-orange-900"
                        >
                          عليه {money(row.balance_before_egp)} ج.م من زيارات قبل كده
                        </button>
                      )}
                      {row.prior_no_shows > 0 && (
                        <p className="text-xs text-rose-600">⚠ مرات عدم الحضور قبل كده: {row.prior_no_shows}</p>
                      )}
                    </td>
                    <td className="px-3 py-3 text-gray-600">
                      {clock(row.time)}
                      <span className="block text-[11px] text-gray-400">{row.source === 'booking' ? 'حجز' : 'بدون حجز'}</span>
                    </td>
                    <td className="px-3 py-3">
                      <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${st.className}`}>{st.label}</span>
                      {row.awaiting_payment && (
                        <span className="mt-1 block text-xs font-medium text-amber-700">في انتظار الدفع أونلاين</span>
                      )}
                      {row.status === 'cancelled' && (row.cancelled_by || row.cancellation_reason) && (
                        <span className="mt-1 block text-xs text-gray-500">
                          {row.cancelled_by && row.cancelled_by in CANCELLED_BY_LABEL
                            ? `من ${CANCELLED_BY_LABEL[row.cancelled_by as CancelledBy].ar}`
                            : ''}
                          {row.cancelled_by && row.cancellation_reason ? ' — ' : ''}
                          {cancelReasonLabel(row.cancellation_reason, 'ar')}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      {row.package_session && !row.invoice ? (
                        <>
                          <p className="font-semibold text-teal-700">من الباقة</p>
                          <p className="text-[11px] text-gray-400">
                            جلسة {row.package_session.number} من {row.package_session.total}
                          </p>
                        </>
                      ) : paid && row.invoice ? (
                        <>
                          <p className="font-semibold text-green-700">✔ {money(row.invoice.paid_egp)} ج.م</p>
                          <p className="text-[11px] text-gray-400">
                            {PAYMENT_METHODS.find((m) => m.code === row.invoice?.payment_method)?.ar ?? 'مدفوع'}
                            {row.invoice.invoice_number ? ` · ${row.invoice.invoice_number}` : ''}
                          </p>
                        </>
                      ) : collectKey === row.key ? (
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-end gap-2">
                            {!hasInvoice(row) && (
                              <label className="text-[11px] text-gray-500">
                                المطلوب
                                <input
                                  type="number"
                                  inputMode="decimal"
                                  min="0"
                                  step="any"
                                  value={due}
                                  onChange={(e) => setDue(e.target.value)}
                                  className="block w-20 rounded-md border border-gray-300 px-2 py-1.5 text-sm text-gray-900"
                                  dir="ltr"
                                />
                              </label>
                            )}
                            <label className="text-[11px] text-gray-500">
                              {hasInvoice(row) ? `المدفوع دلوقتي (الباقي ${money(row.invoice?.remaining_egp ?? 0)})` : 'المدفوع دلوقتي'}
                              <input
                                type="number"
                                inputMode="decimal"
                                min="0"
                                step="any"
                                value={amount}
                                onChange={(e) => setAmount(e.target.value)}
                                className="block w-20 rounded-md border border-gray-300 px-2 py-1.5 text-sm text-gray-900"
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
                          </div>
                          {!hasInvoice(row) && (
                            <div className="flex flex-wrap items-end gap-2">
                              <label className="text-[11px] text-gray-500">
                                خصم (ج.م)
                                <input
                                  type="number"
                                  inputMode="decimal"
                                  min="0"
                                  step="any"
                                  value={discount}
                                  onChange={(e) => {
                                    const before = dueAfterDiscount;
                                    setDiscount(e.target.value);
                                    // Keep "paid now" following the new total while it still equals the old one.
                                    const next = Math.round((Number(due) - (e.target.value === '' ? 0 : Number(e.target.value))) * 100) / 100;
                                    if (Number(amount) === before && next > 0) setAmount(String(next));
                                  }}
                                  className="block w-20 rounded-md border border-gray-300 px-2 py-1.5 text-sm text-gray-900"
                                  dir="ltr"
                                />
                              </label>
                              {discountValue > 0 && (
                                <label className="flex-1 text-[11px] text-gray-500">
                                  سبب الخصم <span className="text-red-500">*</span>
                                  <input
                                    value={discountReason}
                                    onChange={(e) => setDiscountReason(e.target.value)}
                                    maxLength={200}
                                    className="block w-full min-w-[7rem] rounded-md border border-gray-300 px-2 py-1.5 text-sm text-gray-900"
                                  />
                                </label>
                              )}
                            </div>
                          )}
                          {!hasInvoice(row) && discountValue > 0 && (
                            <p className="text-[11px] text-gray-600">بعد الخصم: {money(Math.max(0, dueAfterDiscount))} ج.م</p>
                          )}
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => void collect(row)}
                              disabled={
                                busy ||
                                !(Number(amount) > 0) ||
                                (hasInvoice(row)
                                  ? Number(amount) > Number(due)
                                  : Number(amount) > dueAfterDiscount || (discountValue > 0 && !discountReason.trim()))
                              }
                              className="rounded-md bg-green-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-green-700 disabled:opacity-50"
                            >
                              {busy ? 'جاري التحصيل…' : 'تأكيد التحصيل'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setCollectKey(null)}
                              disabled={busy}
                              className="rounded-md border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                            >
                              رجوع
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          {hasInvoice(row) && row.invoice ? (
                            <div>
                              <p className="text-gray-700">
                                <span className="font-semibold text-gray-900">{money(row.invoice.paid_egp)}</span>
                                {' / '}
                                {money(row.invoice.amount_egp)} ج.م
                              </p>
                              <p className="text-[11px] font-medium text-orange-600">
                                الباقي {money(row.invoice.remaining_egp)} ج.م
                              </p>
                            </div>
                          ) : (
                            <div>
                              <p className="text-gray-700">
                                {row.expected_egp != null ? `${money(row.expected_egp)} ج.م` : 'السعر مش محدد'}
                              </p>
                              {!closed && <p className="text-[11px] text-orange-600">غير مدفوع</p>}
                            </div>
                          )}
                          {can.collect && !closed && !row.package_session && (
                            <button
                              type="button"
                              onClick={() => openCollect(row)}
                              disabled={busyKey !== null}
                              className="rounded-md border border-green-300 px-2.5 py-1 text-xs font-medium text-green-700 hover:bg-green-50 disabled:opacity-50"
                            >
                              {hasInvoice(row) ? 'تحصيل الباقي' : 'تحصيل'}
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap items-start gap-2">
                        {can.queue && row.status === 'booked' && (
                          <button type="button" onClick={() => void checkIn(row)} disabled={busyKey !== null} className="rounded-md bg-teal-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-teal-700 disabled:opacity-50">
                            {busy ? '…' : 'تسجيل حضور'}
                          </button>
                        )}
                        {can.queue && row.status === 'waiting' && (
                          <>
                            <button type="button" onClick={() => void setQueueStatus(row, 'called')} disabled={busyKey !== null} className="rounded-md bg-amber-500 px-2.5 py-1 text-xs font-medium text-white hover:bg-amber-600 disabled:opacity-50">
                              نداء
                            </button>
                            <button type="button" onClick={() => void setQueueStatus(row, 'left')} disabled={busyKey !== null} className="rounded-md border border-gray-300 px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50">
                              مشي
                            </button>
                          </>
                        )}
                        {can.queue && row.status === 'called' && (
                          <>
                            <button type="button" onClick={() => void setQueueStatus(row, 'completed')} disabled={busyKey !== null} className="rounded-md bg-green-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-green-700 disabled:opacity-50">
                              خلص الكشف
                            </button>
                            <button type="button" onClick={() => void setQueueStatus(row, 'skipped')} disabled={busyKey !== null} className="rounded-md border border-gray-300 px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50">
                              تخطّي
                            </button>
                          </>
                        )}
                        {can.collect && !closed && row.patient_phone && (
                          <button
                            type="button"
                            onClick={() => setPackagesForKey(row.key)}
                            disabled={busyKey !== null}
                            className="rounded-md border border-teal-300 px-2.5 py-1 text-xs font-medium text-teal-700 hover:bg-teal-50 disabled:opacity-50"
                          >
                            باقة
                          </button>
                        )}
                        {can.appointments && row.status === 'booked' && row.booking_id && row.booking_status && row.appointment_datetime && (
                          <AppointmentActions
                            bookingId={row.booking_id}
                            status={row.booking_status}
                            appointmentDatetime={row.appointment_datetime}
                            onDone={() => void load()}
                          />
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {packagesRow && packagesRow.patient_phone && (
        <PatientPackages
          row={packagesRow}
          doctorId={doctorId}
          onClose={() => setPackagesForKey(null)}
          onChanged={() => void load()}
        />
      )}

      {balanceFor && balanceFor.patient_phone && (
        <PatientBalance
          name={balanceFor.patient_name}
          phone={balanceFor.patient_phone}
          excludeInvoiceId={balanceFor.invoice?.id ?? null}
          canCollect={can.collect}
          onClose={() => setBalanceFor(null)}
          onChanged={() => void load()}
        />
      )}
    </div>
  );
}
