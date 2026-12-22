'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import type { ClinicClaim } from '@/lib/clinic/claims';
import { clinicToday } from '@/lib/clinic/today';
import { claimsRequest, inputClass, insurerBody, money, type InsurerOption } from '@/components/clinic/claims-ui';

const MAX = 200;

/** Invoices with an insurance share not sent yet: tick them and mark them sent together. */
export default function ClaimsBulkSend() {
  const [claims, setClaims] = useState<ClinicClaim[] | null>(null);
  const [insurers, setInsurers] = useState<InsurerOption[]>([]);
  const [loadError, setLoadError] = useState('');
  const [only, setOnly] = useState('');
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [insurer, setInsurer] = useState('');
  const [sentOn, setSentOn] = useState(clinicToday());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<{ updated: number; skipped: number } | null>(null);

  const load = useCallback(async () => {
    setLoadError('');
    try {
      const [list, options] = await Promise.all([
        claimsRequest<{ claims: ClinicClaim[] }>(''),
        claimsRequest<{ insurers: InsurerOption[] }>('/options'),
      ]);
      setClaims(list.claims.filter((c) => c.status === 'pending' || c.status === 'unassigned'));
      setInsurers(options.insurers);
      setTicked(new Set());
    } catch (e) {
      setLoadError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const names = useMemo(() => [...new Set((claims ?? []).map((c) => c.insurer_name ?? ''))].sort(), [claims]);
  const list = useMemo(
    () => (claims ?? []).filter((c) => only === '' || (only === '-' ? !c.insurer_name : c.insurer_name === only)),
    [claims, only],
  );

  if (loadError) {
    return (
      <div role="alert" className="rounded-2xl bg-white p-8 text-center shadow-card">
        <p className="mb-4 text-sm text-rose-700">{loadError}</p>
        <button type="button" onClick={load} className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700">
          حاول تاني
        </button>
      </div>
    );
  }
  if (!claims) return <div className="h-72 animate-pulse rounded-2xl bg-white shadow-card" aria-busy="true" />;

  const chosen = claims.filter((c) => ticked.has(c.id));
  const total = Math.round(chosen.reduce((a, c) => a + c.covered, 0) * 100) / 100;
  const withoutInsurer = chosen.filter((c) => !c.insurer_id).length;
  const visible = list.slice(0, MAX);
  const allTicked = visible.length > 0 && visible.every((c) => ticked.has(c.id));
  const missing =
    chosen.length === 0
      ? 'علّم على الفواتير الأول'
      : withoutInsurer > 0 && !insurer.trim()
        ? 'اختار شركة للفواتير اللي من غير شركة'
        : !sentOn || sentOn > clinicToday()
          ? 'راجع تاريخ الإرسال'
          : '';

  const toggle = (id: string) =>
    setTicked((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  async function send() {
    if (missing || saving) return;
    setSaving(true);
    setError('');
    try {
      const result = await claimsRequest<{ updated: number; skipped: number }>('/bulk', {
        ids: chosen.map((c) => c.id),
        submitted_on: sentOn,
        insurer: withoutInsurer > 0 ? insurerBody(insurers, insurer) : null,
      });
      setDone(result);
      setInsurer('');
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5" dir="rtl">
      {done && (
        <div role="status" className="rounded-2xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
          اتسجّل إرسال {done.updated} مطالبة.
          {done.skipped > 0 && ` ${done.skipped} ما اتسجّلتش — غالباً حد بعتها أو غيّرها قبلك.`}{' '}
          <Link href="/clinic/billing/insurance" className="font-bold underline">
            شوف المطالبات
          </Link>
        </div>
      )}

      {claims.length === 0 ? (
        <div className="rounded-2xl bg-white px-6 py-14 text-center text-sm text-gray-600 shadow-card">
          <p className="font-medium text-gray-800">مفيش فواتير مستنية إرسال.</p>
          <p className="mt-1">أي فاتورة صادرة مكتوب فيها «تغطية التأمين» بتظهر هنا لحد ما تتبعت للشركة.</p>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 whitespace-nowrap text-sm text-gray-700">
              شركة التأمين
              <select
                value={only}
                onChange={(e) => {
                  setOnly(e.target.value);
                  setTicked(new Set());
                }}
                className={`${inputClass} w-auto`}
              >
                <option value="">الكل</option>
                {names.map((n) => (
                  <option key={n || '-'} value={n || '-'}>
                    {n || 'من غير شركة'}
                  </option>
                ))}
              </select>
            </label>
            {list.length > MAX && <span className="text-xs text-gray-600">بنعرض أول {MAX} من {list.length}</span>}
          </div>

          <div className="overflow-x-auto rounded-2xl bg-white shadow-card">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-gray-600">
                <tr>
                  <th className="px-4 py-3 text-right">
                    <input
                      type="checkbox"
                      aria-label="اختار الكل"
                      checked={allTicked}
                      onChange={() => setTicked(allTicked ? new Set() : new Set(visible.map((c) => c.id)))}
                      className="h-4 w-4 accent-teal-600"
                    />
                  </th>
                  {['الفاتورة', 'المريض', 'شركة التأمين', 'على التأمين'].map((h) => (
                    <th key={h} className="whitespace-nowrap px-4 py-3 text-right font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {visible.map((c) => (
                  <tr key={c.id} className={ticked.has(c.id) ? 'bg-teal-50' : 'hover:bg-gray-50'}>
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        aria-label={`${c.patient_name} ${c.invoice_number}`}
                        checked={ticked.has(c.id)}
                        onChange={() => toggle(c.id)}
                        className="h-4 w-4 accent-teal-600"
                      />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span className="font-mono text-xs" dir="ltr">{c.invoice_number}</span>
                      <span className="block text-xs text-gray-500">{c.invoice_date}</span>
                    </td>
                    <td className="px-4 py-3">
                      {c.patient_name}
                      <span className="block text-xs text-gray-500">{c.doctor_name}</span>
                    </td>
                    <td className="px-4 py-3">{c.insurer_name ?? <span className="text-rose-700">من غير شركة</span>}</td>
                    <td className="whitespace-nowrap px-4 py-3 font-medium">{money(c.covered)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-4 rounded-2xl bg-white p-5 shadow-card">
            <p className="text-sm text-gray-800">
              مختار <b>{chosen.length}</b> · إجمالي <b>{money(total)}</b>
            </p>
            <div className="flex flex-wrap items-end gap-4">
              {withoutInsurer > 0 && (
                <label className="block w-full sm:w-auto sm:min-w-[16rem] sm:flex-1">
                  <span className="mb-1 block text-sm font-medium text-gray-800">
                    الشركة للفواتير اللي من غير شركة ({withoutInsurer})
                  </span>
                  <input
                    list="bulk-insurers"
                    value={insurer}
                    onChange={(e) => setInsurer(e.target.value)}
                    placeholder="اختار من القايمة أو اكتب اسم الشركة"
                    className={inputClass}
                  />
                  <datalist id="bulk-insurers">
                    {insurers.map((o) => (
                      <option key={o.name} value={o.name} />
                    ))}
                  </datalist>
                </label>
              )}
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-gray-800">اتبعتت يوم</span>
                <input
                  type="date"
                  value={sentOn}
                  max={clinicToday()}
                  onChange={(e) => setSentOn(e.target.value)}
                  className={inputClass}
                  dir="ltr"
                />
              </label>
            </div>
            {error && (
              <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                {error}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={send}
                disabled={!!missing || saving}
                className="rounded-lg bg-teal-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-teal-700 disabled:opacity-50"
              >
                {saving ? 'جاري الحفظ...' : 'سجّل إنها اتبعتت'}
              </button>
              {missing && <span className="text-sm text-gray-600">{missing}</span>}
            </div>
            <p className="text-xs text-gray-600">
              ده بيسجّل الإرسال عندك بس. إرسال الورق أو الملف لشركة التأمين بيتم بالطريقة المعتادة بينكم.
            </p>
          </div>
        </>
      )}
    </div>
  );
}
