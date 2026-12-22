'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import type { ClinicClaim } from '@/lib/clinic/claims';
import { clinicToday } from '@/lib/clinic/today';
import { showToast } from '@/components/ui/Toast';
import { patientSide, shareLimits, suggestedShare, type ShareInput } from '@triaji/shared/lib/billing/insurance-claim';
import { claimsRequest, findInsurer, inputClass, insurerBody, money, type InsurerOption } from '@/components/clinic/claims-ui';

interface Options {
  invoices: ClinicClaim[];
  insurers: InsurerOption[];
}

const toShare = (c: ClinicClaim): ShareInput => ({
  subtotal: c.subtotal,
  discount: c.discount,
  patientPaid: c.patient_paid,
  insurerSettled: Math.round((c.paid + c.rejected) * 100) / 100,
});

/** Put part of an invoice on an insurer, or change a claim that is already there. */
export default function ClaimForm({ invoiceId }: { invoiceId: string | null }) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [options, setOptions] = useState<Options | null>(null);
  const [loadError, setLoadError] = useState('');
  const [picked, setPicked] = useState<ClinicClaim | null>(null);

  const [insurer, setInsurer] = useState('');
  const [share, setShare] = useState('');
  const [shareTouched, setShareTouched] = useState(false);
  const [ref, setRef] = useState('');
  const [sent, setSent] = useState(true);
  const [sentOn, setSentOn] = useState(clinicToday());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const pick = useCallback((c: ClinicClaim) => {
    const input = toShare(c);
    setPicked(c);
    setInsurer(c.insurer_name ?? '');
    setShare(String(c.covered > 0 ? c.covered : suggestedShare(input, null)));
    setShareTouched(c.covered > 0);
    setRef(c.claim_ref ?? '');
    setSent(c.covered > 0 ? !!c.submitted_on : true);
    setSentOn(c.submitted_on ?? clinicToday());
    setError('');
  }, []);

  // The search waits for a pause in typing; an answer to an older search is dropped.
  useEffect(() => {
    let live = true;
    const timer = setTimeout(
      async () => {
        setLoadError('');
        try {
          const params = invoiceId ? `?id=${encodeURIComponent(invoiceId)}` : `?q=${encodeURIComponent(query.trim())}`;
          const data = await claimsRequest<Options>(`/options${params}`);
          if (!live) return;
          setOptions(data);
          if (invoiceId) {
            const only = data.invoices[0];
            if (only) pick(only);
            else setLoadError('الفاتورة دي مش موجودة أو ملغية.');
          }
        } catch (e) {
          if (live) setLoadError((e as Error).message);
        }
      },
      query ? 300 : 0,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [query, invoiceId, pick]);

  function changeInsurer(name: string) {
    setInsurer(name);
    if (!picked || shareTouched) return;
    const pct = findInsurer(options?.insurers ?? [], name)?.coverage[picked.doctor_id] ?? null;
    setShare(String(suggestedShare(toShare(picked), pct)));
  }

  if (loadError) {
    return (
      <div role="alert" className="rounded-2xl bg-white p-8 text-center shadow-card">
        <p className="mb-4 text-sm text-rose-700">{loadError}</p>
        <Link href="/clinic/billing/insurance" className="text-sm font-medium text-teal-700">
          رجوع للمطالبات
        </Link>
      </div>
    );
  }

  // ─── Step 1: the invoice ─────────────────────────────────────────────────
  if (!picked) {
    return (
      <div className="space-y-4" dir="rtl">
        {!invoiceId && (
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-gray-800">اختار الفاتورة</span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="اسم المريض أو رقم الفاتورة"
              className={inputClass}
            />
          </label>
        )}
        <div className="overflow-hidden rounded-2xl bg-white shadow-card">
          {!options ? (
            <div className="h-64 animate-pulse" aria-busy="true" />
          ) : options.invoices.length === 0 ? (
            <p className="px-6 py-12 text-center text-sm text-gray-600">
              {query.trim() ? 'مفيش فاتورة بالاسم أو الرقم ده.' : 'لسه مفيش فواتير صادرة في العيادة.'}
            </p>
          ) : (
            <ul className="divide-y divide-gray-100">
              {options.invoices.map((c) => {
                const full = shareLimits(toShare(c)).max <= 0;
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      disabled={full}
                      onClick={() => pick(c)}
                      className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 text-right hover:bg-teal-50 disabled:cursor-not-allowed disabled:bg-gray-50 disabled:text-gray-500"
                    >
                      <span>
                        <span className="block font-medium">{c.patient_name}</span>
                        <span className="block text-xs text-gray-600">
                          <span dir="ltr">{c.invoice_number}</span> · {c.invoice_date} · {c.doctor_name}
                        </span>
                      </span>
                      <span className="text-left text-sm">
                        <span className="block font-medium">{money(c.subtotal - c.discount)}</span>
                        <span className="block text-xs text-gray-600">
                          {full
                            ? 'اتدفعت بالكامل'
                            : c.covered > 0
                              ? `عليها مطالبة ${money(c.covered)}`
                              : c.patient_paid > 0
                                ? `المريض دفع ${money(c.patient_paid)}`
                                : 'لسه ما اتدفعتش'}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    );
  }

  // ─── Step 2: the claim ───────────────────────────────────────────────────
  const input = toShare(picked);
  const limits = shareLimits(input);
  const amount = Math.round(Number(share) * 100) / 100;
  const amountOk = share.trim() !== '' && Number.isFinite(amount) && amount > 0 && amount >= limits.min && amount <= limits.max;
  const side = patientSide(input, amountOk ? amount : 0);
  const locked = picked.paid > 0;
  const missing = !insurer.trim()
    ? 'اختار شركة التأمين'
    : !amountOk
      ? limits.min > 0
        ? `المبلغ لازم يكون بين ${money(limits.min)} و${money(limits.max)}`
        : `اكتب مبلغ لحد ${money(limits.max)}`
      : sent && (!sentOn || sentOn > clinicToday())
        ? 'راجع تاريخ الإرسال'
        : '';

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (missing || saving || !picked) return;
    setSaving(true);
    setError('');
    try {
      await claimsRequest('', {
        invoice_id: picked.id,
        covered_egp: amount,
        insurer: insurerBody(options?.insurers ?? [], insurer),
        claim_ref: ref,
        submitted_on: sent ? sentOn : null,
      });
      showToast('المطالبة اتحفظت', 'success');
      router.push('/clinic/billing/insurance');
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  const facts = [
    ['إجمالي الفاتورة', money(picked.subtotal)],
    ...(picked.discount > 0 ? [['الخصم', money(picked.discount)]] : []),
    ['المريض دفع لحد دلوقتي', money(picked.patient_paid)],
    ...(picked.paid > 0 ? [['التأمين سدد', money(picked.paid)]] : []),
    ...(picked.rejected > 0 ? [['التأمين رفض', money(picked.rejected)]] : []),
  ];

  return (
    <form onSubmit={save} className="max-w-2xl space-y-5" dir="rtl">
      <div className="rounded-2xl bg-white p-5 shadow-card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-bold text-gray-900">{picked.patient_name}</p>
            <p className="text-xs text-gray-600">
              <span dir="ltr">{picked.invoice_number}</span> · {picked.invoice_date} · {picked.doctor_name}
            </p>
          </div>
          {!invoiceId && (
            <button type="button" onClick={() => setPicked(null)} className="text-sm font-medium text-teal-700 hover:text-teal-800">
              فاتورة تانية
            </button>
          )}
        </div>
        <dl className="mt-4 space-y-1 text-sm">
          {facts.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4">
              <dt className="text-gray-600">{k}</dt>
              <dd className="font-medium">{v}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="space-y-4 rounded-2xl bg-white p-5 shadow-card">
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-gray-800">شركة التأمين</span>
          <input
            list="claim-insurers"
            value={insurer}
            onChange={(e) => changeInsurer(e.target.value)}
            disabled={locked}
            placeholder="اختار من القايمة أو اكتب اسم الشركة"
            className={inputClass}
          />
          <datalist id="claim-insurers">
            {(options?.insurers ?? []).map((o) => (
              <option key={o.name} value={o.name} />
            ))}
          </datalist>
          {locked && <span className="mt-1 block text-xs text-gray-600">الشركة سددت جزء من المطالبة، فمش ممكن تتغيّر.</span>}
        </label>

        <label className="block">
          <span className="mb-1 block text-sm font-medium text-gray-800">المبلغ اللي على التأمين (ج.م)</span>
          <input
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            value={share}
            onChange={(e) => {
              setShare(e.target.value);
              setShareTouched(true);
            }}
            className={inputClass}
            dir="ltr"
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-sm font-medium text-gray-800">رقم الموافقة أو المطالبة (اختياري)</span>
          <input value={ref} onChange={(e) => setRef(e.target.value)} maxLength={60} className={inputClass} />
        </label>

        <div className="space-y-2">
          <label className="flex items-center gap-2 text-sm font-medium text-gray-800">
            <input type="checkbox" checked={sent} onChange={(e) => setSent(e.target.checked)} className="h-4 w-4 accent-teal-600" />
            المطالبة اتبعتت للشركة
          </label>
          {sent ? (
            <input
              type="date"
              aria-label="تاريخ الإرسال"
              value={sentOn}
              max={clinicToday()}
              onChange={(e) => setSentOn(e.target.value)}
              className={`${inputClass} max-w-[12rem]`}
              dir="ltr"
            />
          ) : (
            <p className="text-xs text-gray-600">هتفضل «لسه ما اتبعتتش» وتقدر تبعتها مع غيرها من «استيراد من الفواتير».</p>
          )}
        </div>
      </div>

      <div className="rounded-2xl bg-teal-50 px-5 py-4 text-sm text-teal-900">
        {amountOk ? (
          <>
            على التأمين <b>{money(amount)}</b> · على المريض <b>{money(side.patientPays)}</b>
            {side.settled ? ' — المريض مش باقي عليه حاجة.' : ` — باقي عليه ${money(side.patientPays - picked.patient_paid)}.`}
          </>
        ) : (
          'اكتب المبلغ عشان تشوف الباقي على المريض.'
        )}
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={!!missing || saving}
          className="rounded-lg bg-teal-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-teal-700 disabled:opacity-50"
        >
          {saving ? 'جاري الحفظ...' : 'احفظ المطالبة'}
        </button>
        <Link href="/clinic/billing/insurance" className="text-sm font-medium text-gray-700">
          رجوع
        </Link>
        {missing && <span className="text-sm text-gray-600">{missing}</span>}
      </div>
    </form>
  );
}
