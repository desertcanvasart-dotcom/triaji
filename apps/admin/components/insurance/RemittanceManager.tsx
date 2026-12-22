'use client';

import { useMemo, useState } from 'react';
import Modal from '@/components/ui/Modal';
import PageHeader from '@/components/ui/PageHeader';
import { showToast } from '@/components/ui/Toast';
import { ErrorNote, egp, inputClass, primaryButton } from '@/components/billing/provider-ui';
import { clinicDaysAgo, clinicToday } from '@/lib/clinic/today';
import { Field, ListState, More, StatusBadge, Table, day, insurerRequest, useInsurerData } from './insurer-ui';

interface Payment {
  id: string;
  remittance_number: string;
  provider_name: string;
  period_start: string;
  period_end: string;
  total_claims: number;
  total_amount_egp: number;
  status: string;
  paid_at: string | null;
  payment_reference: string | null;
}
interface Provider {
  tenant_id: string;
  name: string;
  claims: number;
  amount: number;
}
interface Unpaid {
  id: string;
  claim_number: string;
  patient_name: string;
  amount_egp: number;
  submitted_at: string;
}

export default function RemittanceManager() {
  const { data, error, reload } = useInsurerData<{ remittances: Payment[]; total: number; can_pay: boolean }>('/remittance');
  const owed = useInsurerData<{ providers: Provider[] }>('/remittance/providers');
  const [paying, setPaying] = useState<Provider | null>(null);
  const providers = owed.data?.providers ?? [];
  return (
    <div dir="rtl">
      <PageHeader icon="💰" title="التسويات" subtitle="المطالبات الموافق عليها ولسه ما اتسددتش، واللي سددته لكل مقدم خدمة." />
      <h2 className="mb-3 text-base font-bold text-gray-900">مستني السداد</h2>
      <ListState loading={!owed.data} error={owed.error} onRetry={owed.reload} empty={providers.length ? null : 'مفيش مطالبات مستنية سداد.'}>
        <Table head={['مقدم الخدمة', 'المطالبات', 'المبلغ', '']}>
          {providers.map((p) => (
            <tr key={p.tenant_id}>
              <td className="font-medium text-gray-900">{p.name}</td>
              <td>{p.claims}</td>
              <td className="whitespace-nowrap font-medium">{egp(p.amount)}</td>
              <td>
                {data?.can_pay && (
                  <button type="button" onClick={() => setPaying(p)} className="font-bold text-teal-700 hover:underline">
                    تسجيل سداد
                  </button>
                )}
              </td>
            </tr>
          ))}
        </Table>
      </ListState>
      {data && !data.can_pay && providers.length > 0 && <p className="mt-2 text-xs text-gray-500">تسجيل السداد من حساب المالية بس.</p>}

      <h2 className="mb-3 mt-8 text-base font-bold text-gray-900">اللي اتسدد</h2>
      <ListState loading={!data} error={error} onRetry={reload} empty={data?.remittances.length ? null : 'لسه مفيش سداد متسجّل.'}>
        <Table head={['رقم التسوية', 'مقدم الخدمة', 'الفترة', 'المطالبات', 'المبلغ', 'اتسددت يوم', 'رقم التحويل', 'الحالة']}>
          {data?.remittances.map((r) => (
            <tr key={r.id}>
              <td className="whitespace-nowrap font-mono text-xs" dir="ltr">
                {r.remittance_number}
              </td>
              <td className="font-medium text-gray-900">{r.provider_name}</td>
              <td className="whitespace-nowrap text-gray-600">
                {day(r.period_start)} – {day(r.period_end)}
              </td>
              <td>{r.total_claims}</td>
              <td className="whitespace-nowrap font-medium">{egp(r.total_amount_egp)}</td>
              <td className="whitespace-nowrap text-gray-600">{day(r.paid_at)}</td>
              <td className="font-mono text-xs">{r.payment_reference ?? '—'}</td>
              <td>
                <StatusBadge status={r.status} />
              </td>
            </tr>
          ))}
        </Table>
        <More shown={data?.remittances.length ?? 0} total={data?.total ?? 0} />
      </ListState>
      {paying && (
        <Pay
          provider={paying}
          onClose={() => setPaying(null)}
          onDone={() => {
            setPaying(null);
            void reload();
            void owed.reload();
          }}
        />
      )}
    </div>
  );
}

function Pay({ provider, onClose, onDone }: { provider: Provider; onClose: () => void; onDone: () => void }) {
  const [start, setStart] = useState(clinicDaysAgo(90));
  const [end, setEnd] = useState(clinicToday());
  const [paidOn, setPaidOn] = useState(clinicToday());
  const [reference, setReference] = useState('');
  // Every claim of the period is paid unless it is unticked.
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const { data, error: loadError, reload } = useInsurerData<{ claims: Unpaid[]; more: boolean }>(
    `/remittance/unpaid-claims?${new URLSearchParams({ provider_tenant_id: provider.tenant_id, period_start: start, period_end: end })}`,
  );
  const chosen = useMemo(() => (data?.claims ?? []).filter((c) => !skipped.has(c.id)), [data, skipped]);
  const total = chosen.reduce((sum, c) => sum + c.amount_egp, 0);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await insurerRequest('/remittance', 'POST', {
        provider_tenant_id: provider.tenant_id,
        period_start: start,
        period_end: end,
        paid_on: paidOn,
        reference,
        claim_ids: chosen.map((c) => c.id),
      });
      showToast('السداد اتسجّل', 'success');
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حصل خطأ، حاول تاني.');
      setSaving(false);
      void reload();
    }
  }
  return (
    <Modal open onClose={onClose} title={`سداد لـ ${provider.name}`} maxWidth="max-w-2xl">
      <form onSubmit={save} className="space-y-4" dir="rtl">
        <p className="text-sm text-gray-600">ده تسجيل بس. حوّل الفلوس لمقدم الخدمة بالطريقة المتفق عليها.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="مطالبات اتقدمت من">
            <input type="date" required max={end} value={start} onChange={(e) => setStart(e.target.value)} className={inputClass} />
          </Field>
          <Field label="لحد">
            <input type="date" required min={start} value={end} onChange={(e) => setEnd(e.target.value)} className={inputClass} />
          </Field>
        </div>
        <ListState loading={!data} error={loadError} onRetry={reload} empty={data?.claims.length ? null : 'مفيش مطالبات مستنية سداد في الفترة دي.'}>
          <ul className="max-h-64 divide-y divide-gray-100 overflow-y-auto rounded-lg border border-gray-200">
            {data?.claims.map((c) => (
              <li key={c.id}>
                <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-teal-700"
                    checked={!skipped.has(c.id)}
                    onChange={() =>
                      setSkipped((s) => {
                        const next = new Set(s);
                        if (!next.delete(c.id)) next.add(c.id);
                        return next;
                      })
                    }
                  />
                  <span className="min-w-0 flex-1">
                    <b className="block text-sm text-gray-900">{c.patient_name}</b>
                    <span className="block text-xs text-gray-500">
                      <span dir="ltr">{c.claim_number}</span> · {day(c.submitted_at)}
                    </span>
                  </span>
                  <span className="whitespace-nowrap text-sm font-medium">{egp(c.amount_egp)}</span>
                </label>
              </li>
            ))}
          </ul>
          {data?.more && <p className="mt-2 text-xs text-amber-800">فيه مطالبات أكتر من كده. سدد دول الأول أو قلل الفترة.</p>}
        </ListState>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="تاريخ السداد">
            <input type="date" required max={clinicToday()} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} className={inputClass} />
          </Field>
          <Field label="رقم الشيك أو التحويل (اختياري)">
            <input maxLength={100} value={reference} onChange={(e) => setReference(e.target.value)} className={inputClass} />
          </Field>
        </div>
        <ErrorNote error={error} />
        <button type="submit" disabled={saving || chosen.length === 0} className={primaryButton}>
          {saving ? 'جاري الحفظ…' : `تسجيل سداد ${egp(total)}`}
        </button>
      </form>
    </Modal>
  );
}
