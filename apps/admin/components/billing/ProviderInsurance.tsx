'use client';

import { useCallback, useEffect, useState } from 'react';
import type { InsuranceData, InsurerPayment, ProviderClaim, ProviderInsurer } from '@/lib/billing/provider-insurance';
import type { ProviderKind } from '@/lib/billing/provider-invoices';
import type { InvoiceClaimStatus } from '@triaji/shared/lib/billing/insurance-claim';
import { CLAIM_BADGES } from '@/components/clinic/claims-ui';
import { showToast } from '@/components/ui/Toast';
import Modal from '@/components/ui/Modal';
import PageHeader from '@/components/ui/PageHeader';
import { ClaimForm, InsurerForm, PaymentForm, RejectForm, SendForm } from './insurance-forms';
import { ErrorNote, dangerButton, egp, providerRequest } from './provider-ui';

type Tab = 'claims' | 'payments' | 'insurers';
type Filter = 'all' | 'overdue' | InvoiceClaimStatus;
type Open =
  | { form: 'claim'; claim: ProviderClaim | null }
  | { form: 'reject'; claim: ProviderClaim }
  | { form: 'send' }
  | { form: 'payment' }
  | { form: 'insurer'; insurer: ProviderInsurer | null }
  | { form: 'delete'; payment: InsurerPayment };

const TABS: { value: Tab; label: string }[] = [
  { value: 'claims', label: 'المطالبات' },
  { value: 'payments', label: 'سداد الشركات' },
  { value: 'insurers', label: 'شركات التأمين' },
];
const FILTERS: Filter[] = ['all', 'unassigned', 'pending', 'submitted', 'partial', 'paid', 'rejected', 'overdue'];
const filterLabel = (f: Filter) => (f === 'all' ? 'الكل' : f === 'overdue' ? 'متأخرة' : CLAIM_BADGES[f].label);
const matches = (c: ProviderClaim, f: Filter) => (f === 'all' ? true : f === 'overdue' ? c.overdue : c.status === f);
const PAGE = 50;

const TITLES: Record<Open['form'], string> = {
  claim: 'مطالبة تأمين',
  reject: 'رفض من شركة التأمين',
  send: 'تجهيز للإرسال',
  payment: 'سداد من شركة تأمين',
  insurer: 'شركة تأمين',
  delete: 'مسح السداد',
};

/** Insurance page of a lab or a pharmacy: claims, what insurers paid, and the insurer list. */
export default function ProviderInsurance({ kind }: { kind: ProviderKind }) {
  const [data, setData] = useState<InsuranceData | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>('claims');
  const [filter, setFilter] = useState<Filter>('all');
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState<Open | null>(null);

  const load = useCallback(async () => {
    setError('');
    try {
      setData(await providerRequest<InsuranceData>(`/${kind}/insurance`));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [kind]);

  useEffect(() => {
    load();
  }, [load]);

  /** Sends one action; the form shows what goes wrong. */
  const send = async (body: Record<string, unknown>, done: string | ((r: { updated?: number; skipped?: number }) => string)) => {
    const result = await providerRequest<{ updated?: number; skipped?: number }>(`/${kind}/insurance`, 'POST', body);
    showToast(typeof done === 'string' ? done : done(result), 'success');
    setOpen(null);
    await load();
  };

  const claims = data?.claims ?? [];
  const sum = (pick: (c: ProviderClaim) => number) => claims.reduce((t, c) => t + pick(c), 0);
  const unsent = claims.filter((c) => c.status === 'pending' || c.status === 'unassigned');
  const list = claims.filter((c) => matches(c, filter));
  const action = { claims: '➕ مطالبة من فاتورة', payments: '➕ سداد جديد', insurers: '➕ شركة جديدة' }[tab];

  return (
    <div dir="rtl" lang="ar">
      <PageHeader
        icon="🛡️"
        title="التأمين"
        subtitle="المبالغ اللي على شركات التأمين، واللي سددته أو رفضته."
        action={
          <button
            type="button"
            disabled={!data}
            onClick={() =>
              setOpen(tab === 'claims' ? { form: 'claim', claim: null } : tab === 'payments' ? { form: 'payment' } : { form: 'insurer', insurer: null })
            }
            className="rounded-xl bg-white px-4 py-2 text-sm font-bold text-teal-800 hover:bg-teal-50 disabled:opacity-60"
          >
            {action}
          </button>
        }
      />

      {error ? (
        <div role="alert" className="rounded-2xl bg-white p-8 text-center shadow-card">
          <p className="mb-4 text-sm text-rose-700">{error}</p>
          <button type="button" onClick={load} className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700">
            حاول تاني
          </button>
        </div>
      ) : !data ? (
        <div className="h-72 animate-pulse rounded-2xl bg-white shadow-card" aria-busy="true" />
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              { label: 'المتبقي على الشركات', value: sum((c) => c.outstanding), color: 'text-teal-800' },
              { label: 'متأخر عن ميعاد السداد', value: sum((c) => (c.overdue ? c.outstanding : 0)), color: 'text-amber-700' },
              { label: 'اتسدد', value: sum((c) => c.paid), color: 'text-green-700' },
              { label: 'مرفوض', value: sum((c) => c.rejected), color: 'text-rose-700' },
            ].map((c) => (
              <div key={c.label} className="rounded-2xl bg-white p-4 shadow-card">
                <p className="text-xs text-gray-600">{c.label}</p>
                <p className={`mt-1 text-lg font-bold ${c.color}`}>{egp(c.value)}</p>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-2 border-b border-gray-200">
            {TABS.map((t) => (
              <button
                key={t.value}
                type="button"
                aria-pressed={tab === t.value}
                onClick={() => setTab(t.value)}
                className={`-mb-px border-b-2 px-3 py-2 text-sm font-bold ${
                  tab === t.value ? 'border-teal-600 text-teal-800' : 'border-transparent text-gray-600 hover:text-gray-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {tab === 'claims' && (
            <>
              {unsent.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                  <span>
                    فواتير عليها تأمين ولسه ما اتبعتتش للشركة: <b>{unsent.length}</b>
                  </span>
                  <button type="button" onClick={() => setOpen({ form: 'send' })} className="font-bold underline">
                    جهّزها للإرسال
                  </button>
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                {FILTERS.map((f) => (
                  <button
                    key={f}
                    type="button"
                    aria-pressed={filter === f}
                    onClick={() => {
                      setFilter(f);
                      setShown(PAGE);
                    }}
                    className={`rounded-lg px-3 py-1.5 text-sm font-medium ${filter === f ? 'bg-teal-600 text-white' : 'bg-white text-gray-700 shadow-card hover:bg-gray-50'}`}
                  >
                    {filterLabel(f)} ({claims.filter((c) => matches(c, f)).length})
                  </button>
                ))}
              </div>
              <Table
                heads={['الفاتورة', 'المريض', 'شركة التأمين', 'اتبعتت يوم', 'على التأمين', 'المتبقي', 'الحالة', 'إجراءات']}
                empty={
                  claims.length === 0
                    ? 'لسه مفيش مطالبات. دوس «مطالبة من فاتورة»، أو اكتب مبلغ «على التأمين» وانت بتعمل الفاتورة.'
                    : 'مفيش مطالبات بالحالة دي.'
                }
                more={list.length > shown ? () => setShown((n) => n + PAGE) : undefined}
              >
                {list.slice(0, shown).map((c) => {
                  const badge = CLAIM_BADGES[c.status ?? 'pending'];
                  return (
                    <tr key={c.id} className="hover:bg-gray-50">
                      <td className="whitespace-nowrap px-4 py-3">
                        <span className="font-mono text-xs" dir="ltr">{c.invoice_number}</span>
                        <span className="block text-xs text-gray-500">{c.invoice_date}</span>
                      </td>
                      <td className="min-w-[8rem] px-4 py-3">{c.patient_name}</td>
                      <td className="px-4 py-3">
                        {c.insurer_name ?? '—'}
                        {c.claim_ref && <span className="block text-xs text-gray-500">رقم: {c.claim_ref}</span>}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">{c.submitted_on ?? '—'}</td>
                      <td className="whitespace-nowrap px-4 py-3">{egp(c.covered)}</td>
                      <td className="whitespace-nowrap px-4 py-3 font-medium">{egp(c.outstanding)}</td>
                      <td className="px-4 py-3">
                        <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${badge.className}`}>{badge.label}</span>
                        {c.overdue && <span className="block pt-1 text-xs font-medium text-rose-700">متأخرة</span>}
                        {c.rejected > 0 && (
                          <span className="block pt-1 text-xs text-gray-600">
                            مرفوض {egp(c.rejected)}: {c.reject_reason}
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <div className="flex gap-3 text-xs font-medium">
                          <button type="button" onClick={() => setOpen({ form: 'claim', claim: c })} className="text-teal-700 hover:text-teal-800">
                            تعديل
                          </button>
                          {c.insurer_id && (c.outstanding > 0 || c.rejected > 0) && (
                            <button type="button" onClick={() => setOpen({ form: 'reject', claim: c })} className="text-rose-700 hover:text-rose-800">
                              رفض
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </Table>
            </>
          )}

          {tab === 'payments' && (
            <Table heads={['التاريخ', 'الشركة', 'المبلغ', 'الفواتير', 'سجّله', 'إجراءات']} empty="لسه مفيش سداد متسجّل من شركات التأمين.">
              {data.payments.map((p) => (
                <tr key={p.id} className="hover:bg-gray-50">
                  <td className="whitespace-nowrap px-4 py-3">{p.payment_date}</td>
                  <td className="px-4 py-3">
                    {p.insurer_name}
                    {p.reference && <span className="block text-xs text-gray-500">رقم: {p.reference}</span>}
                    {p.notes && <span className="block text-xs text-gray-500">{p.notes}</span>}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 font-medium">{egp(p.amount)}</td>
                  <td className="px-4 py-3 text-xs text-gray-600">
                    {p.claims.map((c) => (
                      <span key={c.invoice_number} className="block whitespace-nowrap">
                        <span dir="ltr">{c.invoice_number}</span> · {egp(c.amount)}
                      </span>
                    ))}
                  </td>
                  <td className="px-4 py-3 text-gray-600">{p.by ?? '—'}</td>
                  <td className="px-4 py-3">
                    <button type="button" onClick={() => setOpen({ form: 'delete', payment: p })} className="text-xs font-medium text-rose-700 hover:text-rose-800">
                      مسح
                    </button>
                  </td>
                </tr>
              ))}
            </Table>
          )}

          {tab === 'insurers' && (
            <Table heads={['الشركة', 'نسبة التغطية', 'بتسدد خلال', 'التليفون', 'المتبقي عليها', 'إجراءات']} empty="ضيف شركات التأمين اللي بتتعامل معاها.">
              {data.insurers.map((i) => (
                <tr key={i.id} className={i.active ? 'hover:bg-gray-50' : 'bg-gray-50 text-gray-500'}>
                  <td className="px-4 py-3 font-medium">
                    {i.name}
                    {!i.active && <span className="ms-2 rounded-full bg-gray-200 px-2 py-0.5 text-xs text-gray-700">موقوفة</span>}
                    {i.notes && <span className="block text-xs font-normal text-gray-500">{i.notes}</span>}
                  </td>
                  <td className="px-4 py-3">{i.coverage_pct == null ? '—' : `${i.coverage_pct}%`}</td>
                  <td className="whitespace-nowrap px-4 py-3">{i.payment_terms_days == null ? '—' : `${i.payment_terms_days} يوم`}</td>
                  <td className="px-4 py-3"><bdi dir="ltr">{i.phone ?? '—'}</bdi></td>
                  <td className="whitespace-nowrap px-4 py-3">{egp(claims.reduce((t, c) => t + (c.insurer_id === i.id ? c.outstanding : 0), 0))}</td>
                  <td className="px-4 py-3">
                    <button type="button" onClick={() => setOpen({ form: 'insurer', insurer: i })} className="text-xs font-medium text-teal-700 hover:text-teal-800">
                      تعديل
                    </button>
                  </td>
                </tr>
              ))}
            </Table>
          )}
        </div>
      )}

      <Modal
        open={!!open}
        onClose={() => setOpen(null)}
        title={open ? TITLES[open.form] : ''}
        maxWidth={open?.form === 'payment' || open?.form === 'send' ? 'max-w-2xl' : 'max-w-lg'}
      >
        {open && data && (
          <div dir="rtl">
            {open.form === 'claim' && <ClaimForm kind={kind} claim={open.claim} data={data} send={send} />}
            {open.form === 'reject' && <RejectForm claim={open.claim} send={send} />}
            {open.form === 'send' && <SendForm claims={unsent} data={data} send={send} />}
            {open.form === 'payment' && <PaymentForm data={data} send={send} />}
            {open.form === 'insurer' && <InsurerForm insurer={open.insurer} suggestions={data.suggestions} send={send} />}
            {open.form === 'delete' && <DeletePayment payment={open.payment} send={send} />}
          </div>
        )}
      </Modal>
    </div>
  );
}

function DeletePayment({ payment, send }: { payment: InsurerPayment; send: (b: Record<string, unknown>, done: string) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <div className="space-y-4 text-sm">
      <p className="text-gray-800">
        {payment.insurer_name} · {payment.payment_date}
        <span className="mt-1 block text-lg font-bold">{egp(payment.amount)}</span>
      </p>
      <p className="text-gray-700">امسحه بس لو متسجّل غلط. المبلغ هيرجع «متبقي» على الشركة في الفواتير بتاعته.</p>
      <ErrorNote error={error} />
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError('');
          try {
            await send({ action: 'delete_payment', payment_id: payment.id }, 'السداد اتمسح');
          } catch (e) {
            setError((e as Error).message);
            setBusy(false);
          }
        }}
        className={dangerButton}
      >
        مسح السداد
      </button>
    </div>
  );
}

function Table({ heads, empty, more, children }: { heads: string[]; empty: string; more?: () => void; children: React.ReactNode[] }) {
  return (
    <div className="overflow-hidden rounded-2xl bg-white shadow-card">
      {children.length === 0 ? (
        <p className="px-6 py-14 text-center text-sm text-gray-600">{empty}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-gray-600">
              <tr>
                {heads.map((h) => (
                  <th key={h} className="whitespace-nowrap px-4 py-3 text-right font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">{children}</tbody>
          </table>
        </div>
      )}
      {more && (
        <button type="button" onClick={more} className="w-full border-t border-gray-100 py-3 text-sm font-medium text-teal-700 hover:bg-gray-50">
          عرض المزيد
        </button>
      )}
    </div>
  );
}
