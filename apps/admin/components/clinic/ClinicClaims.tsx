'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import type { ClinicClaim } from '@/lib/clinic/claims';
import type { InvoiceClaimStatus } from '@triaji/shared/lib/billing/insurance-claim';
import { CLAIM_BADGES, claimsRequest, money } from '@/components/clinic/claims-ui';

type Filter = 'all' | 'overdue' | InvoiceClaimStatus;

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'الكل' },
  { value: 'unassigned', label: CLAIM_BADGES.unassigned.label },
  { value: 'pending', label: CLAIM_BADGES.pending.label },
  { value: 'submitted', label: CLAIM_BADGES.submitted.label },
  { value: 'partial', label: CLAIM_BADGES.partial.label },
  { value: 'paid', label: CLAIM_BADGES.paid.label },
  { value: 'rejected', label: CLAIM_BADGES.rejected.label },
  { value: 'overdue', label: 'متأخرة' },
];

const PAGE = 50;

/** The clinic's insurance claims: invoices with a share on an insurer. */
export default function ClinicClaims() {
  const [claims, setClaims] = useState<ClinicClaim[] | null>(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [shown, setShown] = useState(PAGE);

  const load = useCallback(async () => {
    setError('');
    try {
      setClaims((await claimsRequest<{ claims: ClinicClaim[] }>('')).claims);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const matches = (c: ClinicClaim, f: Filter) => (f === 'all' ? true : f === 'overdue' ? c.overdue : c.status === f);
  const list = useMemo(() => (claims ?? []).filter((c) => matches(c, filter)), [claims, filter]);

  if (error) {
    return (
      <div role="alert" className="rounded-2xl bg-white p-8 text-center shadow-card">
        <p className="mb-4 text-sm text-rose-700">{error}</p>
        <button type="button" onClick={load} className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700">
          حاول تاني
        </button>
      </div>
    );
  }
  if (!claims) {
    return (
      <div className="space-y-4" aria-busy="true">
        <div className="h-24 animate-pulse rounded-2xl bg-white shadow-card" />
        <div className="h-72 animate-pulse rounded-2xl bg-white shadow-card" />
      </div>
    );
  }

  const sum = (pick: (c: ClinicClaim) => number) => Math.round(claims.reduce((a, c) => a + pick(c), 0) * 100) / 100;
  const toSend = claims.filter((c) => c.status === 'pending' || c.status === 'unassigned').length;
  const cards = [
    { label: 'المتبقي على شركات التأمين', value: money(sum((c) => c.outstanding)), color: 'text-teal-800' },
    { label: 'متأخر عن ميعاد السداد', value: money(sum((c) => (c.overdue ? c.outstanding : 0))), color: 'text-amber-700' },
    { label: 'اتسدد', value: money(sum((c) => c.paid)), color: 'text-green-700' },
    { label: 'مرفوض', value: money(sum((c) => c.rejected)), color: 'text-rose-700' },
  ];

  return (
    <div className="space-y-5" dir="rtl">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className="rounded-2xl bg-white p-4 shadow-card">
            <p className="text-xs text-gray-600">{c.label}</p>
            <p className={`mt-1 text-xl font-bold ${c.color}`}>{c.value}</p>
          </div>
        ))}
      </div>

      {toSend > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span>
            فيه <b>{toSend}</b> {toSend > 10 || toSend === 1 ? 'فاتورة' : 'فواتير'} عليها تأمين ولسه ما اتبعتتش للشركة.
          </span>
          <Link href="/clinic/billing/insurance/bulk-import" className="font-bold text-amber-900 underline">
            جهّزها للإرسال
          </Link>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => {
          const count = claims.filter((c) => matches(c, f.value)).length;
          return (
            <button
              key={f.value}
              type="button"
              aria-pressed={filter === f.value}
              onClick={() => {
                setFilter(f.value);
                setShown(PAGE);
              }}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                filter === f.value ? 'bg-teal-600 text-white' : 'bg-white text-gray-700 shadow-card hover:bg-gray-50'
              }`}
            >
              {f.label} <span className="tabular-nums">({count})</span>
            </button>
          );
        })}
      </div>

      <div className="overflow-hidden rounded-2xl bg-white shadow-card">
        {list.length === 0 ? (
          <div className="px-6 py-14 text-center text-sm text-gray-600">
            {claims.length === 0 ? (
              <>
                <p className="font-medium text-gray-800">لسه مفيش مطالبات تأمين.</p>
                <p className="mt-1">دوس «مطالبة من فاتورة» عشان تحط جزء من فاتورة على شركة التأمين.</p>
              </>
            ) : (
              'مفيش مطالبات بالحالة دي.'
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-gray-600">
                <tr>
                  {['الفاتورة', 'المريض', 'شركة التأمين', 'اتبعتت يوم', 'على التأمين', 'المتبقي', 'الحالة', ''].map((h, i) => (
                    <th key={i} className="whitespace-nowrap px-4 py-3 text-right font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {list.slice(0, shown).map((c) => {
                  const badge = CLAIM_BADGES[c.status ?? 'pending'];
                  return (
                    <tr key={c.id} className="hover:bg-gray-50">
                      <td className="whitespace-nowrap px-4 py-3">
                        <span className="font-mono text-xs" dir="ltr">{c.invoice_number}</span>
                        <span className="block text-xs text-gray-500">{c.invoice_date}</span>
                      </td>
                      <td className="px-4 py-3">
                        {c.patient_name}
                        <span className="block text-xs text-gray-500">{c.doctor_name}</span>
                      </td>
                      <td className="px-4 py-3">
                        {c.insurer_name ?? '—'}
                        {c.claim_ref && <span className="block text-xs text-gray-500">رقم: {c.claim_ref}</span>}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">{c.submitted_on ?? '—'}</td>
                      <td className="whitespace-nowrap px-4 py-3">{money(c.covered)}</td>
                      <td className="whitespace-nowrap px-4 py-3 font-medium">{money(c.outstanding)}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${badge.className}`}>
                          {badge.label}
                        </span>
                        {c.overdue && <span className="block pt-1 text-xs font-medium text-rose-700">متأخرة</span>}
                        {c.rejected > 0 && c.reject_reason && (
                          <span className="block pt-1 text-xs text-gray-600">سبب الرفض: {c.reject_reason}</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Link
                          href={`/clinic/billing/insurance/create-claim?invoice=${c.id}`}
                          className="text-xs font-medium text-teal-700 hover:text-teal-800"
                        >
                          تعديل
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {list.length > shown && (
          <button
            type="button"
            onClick={() => setShown((n) => n + PAGE)}
            className="w-full border-t border-gray-100 py-3 text-sm font-medium text-teal-700 hover:bg-gray-50"
          >
            عرض المزيد ({list.length - shown})
          </button>
        )}
      </div>

      <p className="text-xs text-gray-600">
        نفس المطالبات دي بتظهر للدكتور في صفحة «التأمين» في حسابه، ومن هناك بيسجّل اللي الشركة سددته أو رفضته.
      </p>
    </div>
  );
}
