'use client';

import { useCallback, useEffect, useState } from 'react';
import type { ClinicInsurer, ClinicInsurersData } from '@/lib/clinic/insurers';
import { InsurerForm } from '@/components/billing/insurance-forms';
import { claimsRequest, money } from '@/components/clinic/claims-ui';
import Modal from '@/components/ui/Modal';
import { showToast } from '@/components/ui/Toast';

/** The clinic's insurance companies: one list for all of its doctors. */
export default function ClinicInsurers() {
  const [data, setData] = useState<ClinicInsurersData | null>(null);
  const [error, setError] = useState('');
  // null: closed. { insurer: null }: a new company.
  const [open, setOpen] = useState<{ insurer: ClinicInsurer | null } | null>(null);

  const load = useCallback(async () => {
    setError('');
    try {
      setData(await claimsRequest<ClinicInsurersData>('/insurers'));
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  /** The shared form sends the company's id; here that is its name before the change. */
  const send = async (body: Record<string, unknown>, done: unknown) => {
    const { action: _action, id, ...values } = body;
    await claimsRequest('/insurers', { ...values, was: id });
    showToast(typeof done === 'string' ? done : 'الشركة اتحفظت', 'success');
    setOpen(null);
    await load();
  };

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
  if (!data) return <div className="h-72 animate-pulse rounded-2xl bg-white shadow-card" aria-busy="true" />;

  return (
    <div className="space-y-4" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-gray-600">
          الشركات اللي العيادة متعاقدة معاها. اللي تضيفه أو تعدّله هنا بيتطبق على كل دكاترة العيادة.
        </p>
        <button
          type="button"
          onClick={() => setOpen({ insurer: null })}
          className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-bold text-white hover:bg-teal-700"
        >
          ➕ شركة جديدة
        </button>
      </div>

      <div className="overflow-hidden rounded-2xl bg-white shadow-card">
        {data.insurers.length === 0 ? (
          <div className="px-6 py-14 text-center text-sm text-gray-600">
            <p className="font-medium text-gray-800">لسه مفيش شركات تأمين.</p>
            <p className="mt-1">ضيف الشركات اللي بتتعامل معاها عشان تختارها في المطالبات.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-gray-600">
                <tr>
                  {['الشركة', 'نسبة التغطية', 'بتسدد خلال', 'التليفون', 'المتبقي عليها', ''].map((h, i) => (
                    <th key={i} className="whitespace-nowrap px-4 py-3 text-right font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {data.insurers.map((i) => (
                  <tr key={i.id} className={i.active ? 'hover:bg-gray-50' : 'bg-gray-50 text-gray-500'}>
                    <td className="px-4 py-3 font-medium">
                      {i.name}
                      {!i.active && <span className="ms-2 rounded-full bg-gray-200 px-2 py-0.5 text-xs text-gray-700">موقوفة</span>}
                      {i.notes && <span className="block text-xs font-normal text-gray-500">{i.notes}</span>}
                      {(i.discount_pct != null || Object.keys(i.prices).length > 0) && (
                        <span className="block text-xs font-normal text-teal-700">
                          التعاقد:{' '}
                          {[
                            i.discount_pct != null ? `خصم ${i.discount_pct}%` : null,
                            Object.keys(i.prices).length > 0 ? `${Object.keys(i.prices).length} سعر متفق عليه` : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      )}
                      {i.doctors < data.doctors && (
                        <span className="block text-xs font-normal text-amber-700">
                          عند {i.doctors} من {data.doctors} دكاترة بس. دوس «تعديل» واحفظ عشان تبقى عند الكل.
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {i.coverage_pct == null ? '—' : `${i.coverage_pct}%`}
                      {i.coverage_differs && <span className="block text-xs text-amber-700">مختلفة بين الدكاترة</span>}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">{i.payment_terms_days == null ? '—' : `${i.payment_terms_days} يوم`}</td>
                    <td className="px-4 py-3">
                      <bdi dir="ltr">{i.phone ?? '—'}</bdi>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">{money(i.outstanding)}</td>
                    <td className="px-4 py-3">
                      <button type="button" onClick={() => setOpen({ insurer: i })} className="text-xs font-medium text-teal-700 hover:text-teal-800">
                        تعديل
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal open={!!open} onClose={() => setOpen(null)} title="شركة تأمين">
        {open && (
          <div dir="rtl" className="space-y-3">
            {open.insurer?.coverage_differs && (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                نسبة التغطية مختلفة بين الدكاترة دلوقتي. الحفظ هيخليها واحدة عند الكل.
              </p>
            )}
            <InsurerForm
              insurer={open.insurer}
              suggestions={data.suggestions}
              send={send}
              contract={{
                discount_pct: open.insurer?.discount_pct ?? null,
                prices: open.insurer?.prices ?? {},
                visitTypes: data.visit_types.map((v) => ({
                  id: v.id,
                  label: data.doctors > 1 ? `${v.name} — ${v.doctor_name}` : v.name,
                  price_egp: v.price_egp,
                })),
              }}
            />
          </div>
        )}
      </Modal>
    </div>
  );
}
