'use client';

import { useCallback, useEffect, useState } from 'react';
import type { InvoiceOptions, ProviderInvoice, ProviderKind } from '@/lib/billing/provider-invoices';
import { clinicToday } from '@/lib/clinic/today';
import { showToast } from '@/components/ui/Toast';
import Modal from '@/components/ui/Modal';
import PageHeader from '@/components/ui/PageHeader';
import ProviderInvoiceForm from './ProviderInvoiceForm';
import { COLLECT_METHODS, METHOD_LABELS, egp, inputClass, invoiceRequest } from './provider-ui';

interface Listing {
  invoices: ProviderInvoice[];
  unpaid: ProviderInvoice[];
  collected: { method: string; count: number; total: number }[];
}

const BADGES: Record<ProviderInvoice['status'], { label: string; className: string }> = {
  draft: { label: 'مسودة', className: 'bg-gray-100 text-gray-700' },
  issued: { label: 'غير مدفوعة', className: 'bg-amber-100 text-amber-800' },
  paid: { label: 'مدفوعة', className: 'bg-green-100 text-green-700' },
  cancelled: { label: 'ملغاة', className: 'bg-rose-100 text-rose-700' },
};

/** The invoices page of a lab or a pharmacy: today's list, what is unpaid, and a new invoice. */
export default function ProviderBilling({ kind }: { kind: ProviderKind }) {
  const [date, setDate] = useState(clinicToday());
  const [view, setView] = useState<'day' | 'unpaid'>('day');
  const [data, setData] = useState<Listing | null>(null);
  const [error, setError] = useState('');
  const [options, setOptions] = useState<InvoiceOptions | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [acting, setActing] = useState<{ invoice: ProviderInvoice; action: 'collect' | 'cancel' } | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      setData(await invoiceRequest<Listing>(kind, `?date=${encodeURIComponent(date)}`));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [kind, date]);

  useEffect(() => {
    if (date) load();
  }, [load, date]);

  async function openForm() {
    setBusy(true);
    try {
      setOptions(await invoiceRequest<InvoiceOptions>(kind, '/options'));
      setFormOpen(true);
    } catch (e) {
      showToast((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function act(body: { action: 'collect'; method: string } | { action: 'cancel' }) {
    if (!acting || busy) return;
    setBusy(true);
    setActionError('');
    try {
      await invoiceRequest(kind, `/${acting.invoice.id}`, 'PATCH', body);
      showToast(body.action === 'collect' ? 'اتسجّل التحصيل' : 'الفاتورة اتلغت', 'success');
      setActing(null);
      await load();
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const rows = data ? (view === 'day' ? data.invoices : data.unpaid) : [];
  const collected = (data?.collected ?? []).reduce((a, m) => a + m.total, 0);
  const owed = (data?.unpaid ?? []).reduce((a, i) => a + i.patient_pays, 0);
  const small = 'text-xs font-medium';

  return (
    <div dir="rtl" lang="ar">
      <PageHeader
        icon="💰"
        title="الفواتير"
        subtitle={kind === 'lab' ? 'فواتير التحاليل والأشعة، والتحصيل، والطباعة.' : 'فواتير الأدوية، والتحصيل، والطباعة.'}
        action={
          <button
            type="button"
            onClick={openForm}
            disabled={busy}
            className="rounded-xl bg-white px-4 py-2 text-sm font-bold text-teal-800 hover:bg-teal-50 disabled:opacity-60"
          >
            ➕ فاتورة جديدة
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
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-2xl bg-white p-4 shadow-card">
              <p className="text-xs text-gray-600">اتحصّل يوم {date}</p>
              <p className="mt-1 text-xl font-bold text-green-700">{data ? egp(collected) : '…'}</p>
              <p className="mt-1 text-xs text-gray-600">
                {(data?.collected ?? []).map((m) => `${METHOD_LABELS[m.method] ?? m.method}: ${egp(m.total)}`).join(' · ') || '—'}
              </p>
            </div>
            <div className="rounded-2xl bg-white p-4 shadow-card">
              <p className="text-xs text-gray-600">لسه ما اتحصّلش (كل الأيام)</p>
              <p className="mt-1 text-xl font-bold text-amber-700">{data ? egp(owed) : '…'}</p>
              <p className="mt-1 text-xs text-gray-600">عدد الفواتير: {data?.unpaid.length ?? '…'}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(['day', 'unpaid'] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => setView(v)}
                className={`rounded-lg px-3 py-2 text-sm font-medium ${view === v ? 'bg-teal-600 text-white' : 'bg-white text-gray-700 shadow-card hover:bg-gray-50'}`}
              >
                {v === 'day' ? 'فواتير اليوم المختار' : 'كل اللي ما اتحصّلش'}
              </button>
            ))}
            <div>
              <input
                type="date"
                aria-label="اليوم"
                value={date}
                max={clinicToday()}
                onChange={(e) => {
                  if (e.target.value) setDate(e.target.value);
                  setView('day');
                }}
                className={inputClass}
                dir="ltr"
              />
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl bg-white shadow-card">
            {!data ? (
              <div className="h-56 animate-pulse" aria-busy="true" />
            ) : rows.length === 0 ? (
              <p className="px-6 py-14 text-center text-sm text-gray-600">
                {view === 'day' ? 'مفيش فواتير في اليوم ده.' : 'كل الفواتير اتحصّلت.'}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 text-gray-600">
                    <tr>
                      {['الفاتورة', 'المريض', 'الإجمالي', 'على التأمين', 'المريض يدفع', 'الحالة', 'إجراءات'].map((h) => (
                        <th key={h} className="whitespace-nowrap px-4 py-3 text-right font-medium">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {rows.map((i) => (
                      <tr key={i.id} className="hover:bg-gray-50">
                        <td className="whitespace-nowrap px-4 py-3">
                          <span className="font-mono text-xs" dir="ltr">{i.invoice_number}</span>
                          <span className="block text-xs text-gray-500">{i.invoice_date}</span>
                        </td>
                        <td className="min-w-[10rem] px-4 py-3">
                          {i.patient_name}
                          <span className="line-clamp-1 max-w-xs text-xs text-gray-500">{i.items}</span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">{egp(i.subtotal)}</td>
                        <td className="whitespace-nowrap px-4 py-3">{i.insurance > 0 ? egp(i.insurance) : '—'}</td>
                        <td className="whitespace-nowrap px-4 py-3 font-medium">{egp(i.patient_pays)}</td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${BADGES[i.status].className}`}>{BADGES[i.status].label}</span>
                          {i.status === 'paid' && i.payment_method && (
                            <span className="block pt-1 text-xs text-gray-500">{METHOD_LABELS[i.payment_method] ?? i.payment_method}</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <div className="flex gap-3">
                            {i.status === 'issued' && (
                              <button type="button" onClick={() => { setActionError(''); setActing({ invoice: i, action: 'collect' }); }} className={`${small} text-green-700 hover:text-green-800`}>
                                تحصيل
                              </button>
                            )}
                            <a href={`/${kind}/billing/invoice/${i.id}`} target="_blank" rel="noopener" className={`${small} text-teal-700 hover:text-teal-800`}>
                              طباعة
                            </a>
                            {i.status === 'issued' && (
                              <button type="button" onClick={() => { setActionError(''); setActing({ invoice: i, action: 'cancel' }); }} className={`${small} text-rose-700 hover:text-rose-800`}>
                                إلغاء
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title="فاتورة جديدة" maxWidth="max-w-2xl">
        {options && (
          <ProviderInvoiceForm
            kind={kind}
            options={options}
            onSaved={() => {
              setFormOpen(false);
              setView('day');
              // A new invoice is dated today; changing the date reloads by itself.
              if (date === clinicToday()) load();
              else setDate(clinicToday());
            }}
          />
        )}
      </Modal>

      <Modal
        open={!!acting}
        onClose={() => !busy && setActing(null)}
        title={acting?.action === 'collect' ? 'تحصيل الفاتورة' : 'إلغاء الفاتورة'}
        maxWidth="max-w-md"
      >
        {acting && (
          <div className="space-y-4 text-sm">
            <p className="text-gray-800">
              {acting.invoice.patient_name} · <span dir="ltr">{acting.invoice.invoice_number}</span>
              <span className="mt-1 block text-lg font-bold">{egp(acting.invoice.patient_pays)}</span>
            </p>
            {acting.action === 'collect' ? (
              <>
                <p className="text-gray-700">المريض دفع إزاي؟</p>
                <div className="flex flex-wrap gap-2">
                  {COLLECT_METHODS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      disabled={busy}
                      onClick={() => act({ action: 'collect', method: m })}
                      className="rounded-lg bg-teal-600 px-4 py-2.5 font-bold text-white hover:bg-teal-700 disabled:opacity-50"
                    >
                      {METHOD_LABELS[m]}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <>
                <p className="text-gray-700">الفاتورة هتفضل ظاهرة كملغاة وما ينفعش ترجع. لو كانت لطلب، تقدر تعمل له فاتورة جديدة.</p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => act({ action: 'cancel' })}
                  className="rounded-lg bg-rose-600 px-4 py-2.5 font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  إلغاء الفاتورة
                </button>
              </>
            )}
            {actionError && (
              <p role="alert" className="text-rose-700">
                {actionError}
              </p>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
