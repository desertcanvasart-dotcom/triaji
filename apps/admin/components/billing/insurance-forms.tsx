'use client';

import { useEffect, useId, useState } from 'react';
import type { InsuranceData, ProviderClaim, ProviderInsurer } from '@/lib/billing/provider-insurance';
import type { ProviderKind } from '@/lib/billing/provider-invoices';
import { clinicToday } from '@/lib/clinic/today';
import { ErrorNote, dangerButton, egp, inputClass, primaryButton, providerRequest } from './provider-ui';

/** The forms of the lab / pharmacy insurance page. Each sends one action. */

type Send = (
  body: Record<string, unknown>,
  done: string | ((r: { updated?: number; skipped?: number }) => string),
) => Promise<void>;

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Runs a save once at a time and keeps the message when it fails. */
function useSave() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (save: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await save();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return { busy, error, run };
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-gray-800">{label}</span>
      {children}
    </label>
  );
}

const amountProps = { type: 'number', inputMode: 'decimal', min: 0, step: '0.01', className: inputClass } as const;

/** Pick an insurer from the list, or type a new one. */
function InsurerInput({ data, value, onChange, disabled }: { data: InsuranceData; value: string; onChange: (v: string) => void; disabled?: boolean }) {
  const id = useId();
  return (
    <>
      <input list={id} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} maxLength={120} placeholder="اختار أو اكتب اسم الشركة" className={inputClass} />
      <datalist id={id}>
        {[...data.insurers.filter((i) => i.active).map((i) => i.name), ...data.suggestions].map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
    </>
  );
}

export function ClaimForm({ kind, claim, data, send }: { kind: ProviderKind; claim: ProviderClaim | null; data: InsuranceData; send: Send }) {
  const [picked, setPicked] = useState<ProviderClaim | null>(claim);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<ProviderClaim[] | null>(null);
  const [searchError, setSearchError] = useState('');
  const [insurer, setInsurer] = useState(claim?.insurer_name ?? '');
  const [covered, setCovered] = useState(claim ? String(claim.covered) : '');
  const [touched, setTouched] = useState(!!claim);
  const [ref, setRef] = useState(claim?.claim_ref ?? '');
  const [sent, setSent] = useState(claim?.submitted_on ?? '');
  const { busy, error, run } = useSave();

  useEffect(() => {
    if (claim) return;
    let current = true;
    const timer = setTimeout(async () => {
      try {
        const r = await providerRequest<{ invoices: ProviderClaim[] }>(`/${kind}/insurance?q=${encodeURIComponent(query)}`);
        if (current) {
          setFound(r.invoices);
          setSearchError('');
        }
      } catch (e) {
        if (current) setSearchError((e as Error).message);
      }
    }, query ? 300 : 0);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [claim, kind, query]);

  if (!picked) {
    return (
      <div className="space-y-3">
        <Field label="اختار الفاتورة">
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="اسم المريض أو رقم الفاتورة" className={inputClass} />
        </Field>
        <ErrorNote error={searchError} />
        {found?.length === 0 && <p className="py-6 text-center text-sm text-gray-600">مفيش فواتير غير مدفوعة بالاسم أو الرقم ده.</p>}
        <ul className="divide-y divide-gray-100">
          {(found ?? []).map((i) => (
            <li key={i.id}>
              <button
                type="button"
                onClick={() => {
                  setPicked(i);
                  setCovered(String(i.max));
                }}
                className="flex w-full items-center justify-between gap-3 px-2 py-3 text-right text-sm hover:bg-teal-50"
              >
                <span>
                  {i.patient_name}
                  <span className="block text-xs text-gray-500">
                    <span dir="ltr">{i.invoice_number}</span> · {i.invoice_date}
                  </span>
                </span>
                <span className="whitespace-nowrap font-medium">{egp(i.net)}</span>
              </button>
            </li>
          ))}
        </ul>
        <p className="text-xs text-gray-600">الفاتورة اللي المريض دفعها كلها مش بتظهر هنا.</p>
      </div>
    );
  }

  const invoice = picked;
  const min = round2(invoice.paid + invoice.rejected);
  const amount = Number(covered);
  const problem = !insurer.trim()
    ? 'اختار شركة التأمين.'
    : !(amount > 0)
      ? 'اكتب المبلغ اللي على الشركة.'
      : amount > invoice.max
        ? `أقصى مبلغ ${egp(invoice.max)}`
        : amount < min
          ? `الشركة سددت أو رفضت ${egp(min)} خلاص.`
          : '';

  /** The insurer's usual % fills the share, until someone types one. */
  function chooseInsurer(name: string) {
    setInsurer(name);
    const pct = data.insurers.find((i) => i.name.toLowerCase() === name.trim().toLowerCase())?.coverage_pct;
    if (!touched && pct) setCovered(String(Math.min(invoice.max, round2((invoice.net * pct) / 100))));
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (problem) return;
        run(() =>
          send({ action: 'claim', invoice_id: invoice.id, insurer, covered_egp: covered, claim_ref: ref, submitted_on: sent || null }, 'المطالبة اتحفظت'),
        );
      }}
    >
      <div className="flex items-center justify-between rounded-xl bg-gray-50 px-4 py-3 text-sm">
        <span>
          {invoice.patient_name}
          <span className="block text-xs text-gray-500" dir="ltr">{invoice.invoice_number}</span>
        </span>
        <b>{egp(invoice.net)}</b>
      </div>
      <Field label="شركة التأمين">
        <InsurerInput data={data} value={insurer} onChange={chooseInsurer} disabled={invoice.paid > 0} />
      </Field>
      <Field label="على الشركة (ج.م)">
        <input
          {...amountProps}
          value={covered}
          disabled={invoice.locked}
          onChange={(e) => {
            setTouched(true);
            setCovered(e.target.value);
          }}
        />
      </Field>
      <p className="text-sm text-gray-700">
        {invoice.locked ? 'المريض دفع نصيبه خلاص، فالمبلغ ما ينفعش يتغيّر.' : <>المريض يدفع: <b>{egp(Math.max(0, round2(invoice.net - (amount || 0))))}</b></>}
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="رقم المطالبة أو الموافقة">
          <input value={ref} onChange={(e) => setRef(e.target.value)} maxLength={60} className={inputClass} />
        </Field>
        <Field label="اتبعتت للشركة يوم">
          <input type="date" value={sent} max={clinicToday()} onChange={(e) => setSent(e.target.value)} className={inputClass} />
        </Field>
      </div>
      <ErrorNote error={error} />
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={!!problem || busy} className={primaryButton}>حفظ المطالبة</button>
        {problem && <span className="text-sm text-gray-600">{problem}</span>}
      </div>
    </form>
  );
}

export function RejectForm({ claim, send }: { claim: ProviderClaim; send: Send }) {
  const max = round2(claim.covered - claim.paid);
  const [amount, setAmount] = useState(String(claim.rejected || claim.outstanding));
  const [reason, setReason] = useState(claim.reject_reason ?? '');
  const { busy, error, run } = useSave();
  const value = Number(amount);
  const valid = amount !== '' && value > 0 && value <= max && !!reason.trim();
  const save = (amount_egp: number | string, done: string) => run(() => send({ action: 'reject', invoice_id: claim.id, amount_egp, reason }, done));
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) save(amount, 'الرفض اتسجّل');
      }}
    >
      <p className="text-sm text-gray-800">
        {claim.patient_name} · {claim.insurer_name} · على الشركة {egp(claim.covered)}
      </p>
      <Field label={`المبلغ المرفوض (لحد ${egp(max)})`}>
        <input {...amountProps} max={max} value={amount} onChange={(e) => setAmount(e.target.value)} />
      </Field>
      <Field label="سبب الرفض">
        <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} className={inputClass} />
      </Field>
      <ErrorNote error={error} />
      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={!valid || busy} className={dangerButton}>تسجيل الرفض</button>
        {claim.rejected > 0 && (
          <button type="button" disabled={busy} onClick={() => save(0, 'الرفض اتشال')} className="rounded-lg bg-gray-100 px-5 py-2.5 text-sm font-bold text-gray-800 hover:bg-gray-200">
            شيل الرفض
          </button>
        )}
      </div>
    </form>
  );
}

const MAX_PICK = 200;

export function SendForm({ claims, data, send }: { claims: ProviderClaim[]; data: InsuranceData; send: Send }) {
  const list = claims.slice(0, MAX_PICK);
  const [ids, setIds] = useState(() => new Set(list.map((c) => c.id)));
  const [date, setDate] = useState(clinicToday());
  const [insurer, setInsurer] = useState('');
  const { busy, error, run } = useSave();
  const chosen = list.filter((c) => ids.has(c.id));
  const without = chosen.filter((c) => !c.insurer_id).length;
  const problem = chosen.length === 0 ? 'اختار فاتورة.' : !date ? 'اختار التاريخ.' : without > 0 && !insurer.trim() ? 'اختار الشركة للفواتير اللي من غير شركة.' : '';
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (problem) return;
        run(() =>
          send({ action: 'send', ids: chosen.map((c) => c.id), submitted_on: date, insurer }, (r) =>
            r.skipped ? `اتسجّل إرسال ${r.updated}، و${r.skipped} ما اتغيّروش` : `اتسجّل إرسال ${r.updated}`,
          ),
        );
      }}
    >
      <p className="text-sm text-gray-700">ده بيسجّل إن المطالبات اتبعتت. ابعتها للشركة بنفسك بالطريقة المتفق عليها.</p>
      <ul className="max-h-64 divide-y divide-gray-100 overflow-y-auto rounded-xl border border-gray-200">
        {list.map((c) => (
          <li key={c.id}>
            <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 text-sm hover:bg-gray-50">
              <input
                type="checkbox"
                checked={ids.has(c.id)}
                onChange={() => setIds((prev) => { const next = new Set(prev); if (!next.delete(c.id)) next.add(c.id); return next; })}
                className="h-4 w-4 accent-teal-600"
              />
              <span className="flex-1">
                {c.patient_name}
                <span className="block text-xs text-gray-500">{c.insurer_name ?? 'من غير شركة'} · <span dir="ltr">{c.invoice_number}</span></span>
              </span>
              <span className="whitespace-nowrap font-medium">{egp(c.covered)}</span>
            </label>
          </li>
        ))}
      </ul>
      {without > 0 && (
        <Field label={`الشركة للفواتير اللي من غير شركة (${without})`}>
          <InsurerInput data={data} value={insurer} onChange={setInsurer} />
        </Field>
      )}
      <Field label="اتبعتت يوم">
        <input type="date" value={date} max={clinicToday()} onChange={(e) => setDate(e.target.value)} className={inputClass} />
      </Field>
      <ErrorNote error={error} />
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={!!problem || busy} className={primaryButton}>
          تسجيل إرسال {chosen.length} · {egp(chosen.reduce((t, c) => t + c.covered, 0))}
        </button>
        {problem && <span className="text-sm text-gray-600">{problem}</span>}
      </div>
    </form>
  );
}

export function PaymentForm({ data, send }: { data: InsuranceData; send: Send }) {
  const owing = data.insurers.filter((i) => data.claims.some((c) => c.insurer_id === i.id && c.outstanding > 0));
  const [insurerId, setInsurerId] = useState(owing.length === 1 ? owing[0]!.id : '');
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [date, setDate] = useState(clinicToday());
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const { busy, error, run } = useSave();

  // Oldest first, the order insurers usually settle in.
  const claims = data.claims.filter((c) => c.insurer_id === insurerId && c.outstanding > 0).reverse();
  const paying = claims.filter((c) => c.id in amounts);
  const total = round2(paying.reduce((t, c) => t + (Number(amounts[c.id]) || 0), 0));
  const wrong = paying.some((c) => !(Number(amounts[c.id]) > 0) || Number(amounts[c.id]) > c.outstanding);
  const problem = !insurerId
    ? 'اختار الشركة.'
    : paying.length === 0
      ? 'علّم على الفواتير اللي الشركة سددتها.'
      : paying.length > MAX_PICK
        ? `الحد الأقصى ${MAX_PICK} فاتورة في المرة.`
        : wrong
          ? 'راجع المبالغ: كل مبلغ لازم يكون لحد المتبقي.'
          : !date
            ? 'اختار التاريخ.'
            : '';

  if (owing.length === 0) return <p className="py-6 text-center text-sm text-gray-600">مفيش مبالغ متبقية على أي شركة تأمين.</p>;
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (problem) return;
        run(() =>
          send(
            {
              action: 'payment',
              insurer_id: insurerId,
              payment_date: date,
              reference,
              notes,
              allocations: paying.map((c) => ({ invoice_id: c.id, amount_egp: amounts[c.id] })),
            },
            'السداد اتسجّل',
          ),
        );
      }}
    >
      <Field label="شركة التأمين">
        <select
          value={insurerId}
          onChange={(e) => {
            setInsurerId(e.target.value);
            setAmounts({});
          }}
          className={inputClass}
        >
          <option value="">اختار الشركة</option>
          {owing.map((i) => (
            <option key={i.id} value={i.id}>{i.name}</option>
          ))}
        </select>
      </Field>
      {insurerId && (
        <div>
          <div className="mb-1 flex items-center justify-between text-sm">
            <span className="font-medium text-gray-800">الفواتير اللي سددتها</span>
            <button
              type="button"
              onClick={() => setAmounts(paying.length === claims.length ? {} : Object.fromEntries(claims.map((c) => [c.id, String(c.outstanding)])))}
              className="font-medium text-teal-700 hover:text-teal-800"
            >
              {paying.length === claims.length ? 'شيل الكل' : 'علّم الكل'}
            </button>
          </div>
          <ul className="max-h-64 divide-y divide-gray-100 overflow-y-auto rounded-xl border border-gray-200">
            {claims.map((c) => (
              <li key={c.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
                <label className="flex flex-1 cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    checked={c.id in amounts}
                    onChange={() =>
                      setAmounts((prev) => {
                        const { [c.id]: had, ...rest } = prev;
                        return had === undefined ? { ...prev, [c.id]: String(c.outstanding) } : rest;
                      })
                    }
                    className="h-4 w-4 accent-teal-600"
                  />
                  <span>
                    {c.patient_name}
                    <span className="block text-xs text-gray-500">
                      <span dir="ltr">{c.invoice_number}</span> · متبقي {egp(c.outstanding)}
                    </span>
                  </span>
                </label>
                {c.id in amounts && (
                  <div className="w-28">
                    <input
                      {...amountProps}
                      aria-label={`المبلغ المسدد على ${c.invoice_number}`}
                      value={amounts[c.id]}
                      onChange={(e) => setAmounts((prev) => ({ ...prev, [c.id]: e.target.value }))}
                    />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="تاريخ السداد">
          <input type="date" value={date} max={clinicToday()} onChange={(e) => setDate(e.target.value)} className={inputClass} />
        </Field>
        <Field label="رقم الشيك أو التحويل (اختياري)">
          <input value={reference} onChange={(e) => setReference(e.target.value)} maxLength={80} className={inputClass} />
        </Field>
      </div>
      <Field label="ملاحظات (اختياري)">
        <input value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} className={inputClass} />
      </Field>
      <ErrorNote error={error} />
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={!!problem || busy} className={primaryButton}>تسجيل سداد {egp(total)}</button>
        {problem && <span className="text-sm text-gray-600">{problem}</span>}
      </div>
    </form>
  );
}

/** A clinic company's contract (migration 109); labs and pharmacies have none. */
export interface InsurerContract {
  discount_pct: number | null;
  prices: Record<string, number>;
  visitTypes: { id: string; label: string; price_egp: number | null }[];
}

export function InsurerForm({
  insurer,
  suggestions,
  send,
  contract,
}: {
  insurer: ProviderInsurer | null;
  suggestions: string[];
  send: Send;
  contract?: InsurerContract;
}) {
  const [discount, setDiscount] = useState(contract?.discount_pct?.toString() ?? '');
  const [prices, setPrices] = useState<Record<string, string>>(
    Object.fromEntries(Object.entries(contract?.prices ?? {}).map(([id, p]) => [id, String(p)])),
  );
  // Every visit type is sent, so an emptied price is removed.
  const terms = contract
    ? { discount_pct: discount, prices: Object.fromEntries(contract.visitTypes.map((v) => [v.id, prices[v.id] ?? ''])) }
    : {};
  const [name, setName] = useState(insurer?.name ?? '');
  const [coverage, setCoverage] = useState(insurer?.coverage_pct?.toString() ?? '');
  const [days, setDays] = useState(insurer?.payment_terms_days?.toString() ?? '');
  const [phone, setPhone] = useState(insurer?.phone ?? '');
  const [notes, setNotes] = useState(insurer?.notes ?? '');
  const [active, setActive] = useState(insurer?.active ?? true);
  const { busy, error, run } = useSave();
  const list = useId();
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        run(() =>
          send({ action: 'insurer', id: insurer?.id, name, coverage_pct: coverage, payment_terms_days: days, phone, notes, active, ...terms }, 'الشركة اتحفظت'),
        );
      }}
    >
      <Field label="اسم الشركة">
        <input list={list} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} className={inputClass} />
      </Field>
      <datalist id={list}>
        {suggestions.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="نسبة التغطية % (اختياري)">
          <input {...amountProps} max={100} value={coverage} onChange={(e) => setCoverage(e.target.value)} />
        </Field>
        <Field label="بتسدد خلال كام يوم (اختياري)">
          <input {...amountProps} step={1} max={365} value={days} onChange={(e) => setDays(e.target.value)} />
        </Field>
      </div>
      <p className="text-xs text-gray-600">النسبة بتملى المبلغ في المطالبة لوحدها. والمطالبة بتبقى «متأخرة» بعد المدة دي من تاريخ الفاتورة (60 يوم لو سيبتها فاضية).</p>
      {contract && (
        <>
          <Field label="خصم التعاقد % (اختياري)">
            <input {...amountProps} max={100} value={discount} onChange={(e) => setDiscount(e.target.value)} />
          </Field>
          {contract.visitTypes.length > 0 && (
            <fieldset className="rounded-lg border border-gray-200 p-3">
              <legend className="px-1 text-sm font-medium text-gray-800">أسعار متفق عليها</legend>
              <p className="mb-2 text-xs text-gray-600">
                السعر المتفق عليه لنوع الكشف بيتحط في الفاتورة بدل سعر الدكتور. نوع الكشف اللي من غير سعر بياخد خصم التعاقد.
              </p>
              <div className="space-y-2">
                {contract.visitTypes.map((v) => (
                  <label key={v.id} className="flex items-center justify-between gap-3 text-sm text-gray-800">
                    <span>
                      {v.label}
                      {v.price_egp != null && <span className="ms-1 text-xs text-gray-500">(سعره {egp(v.price_egp)})</span>}
                    </span>
                    <input
                      {...amountProps}
                      className={`${inputClass} !w-28`}
                      dir="ltr"
                      value={prices[v.id] ?? ''}
                      onChange={(e) => setPrices({ ...prices, [v.id]: e.target.value })}
                    />
                  </label>
                ))}
              </div>
            </fieldset>
          )}
        </>
      )}
      <Field label="التليفون (اختياري)">
        <input value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={40} dir="ltr" className={inputClass} />
      </Field>
      <Field label="ملاحظات (اختياري)">
        <input value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} className={inputClass} />
      </Field>
      {insurer && (
        <label className="flex items-center gap-2 text-sm text-gray-800">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="h-4 w-4 accent-teal-600" />
          لسه بنتعامل معاها (لو شلتها مش هتظهر في الاختيارات)
        </label>
      )}
      <ErrorNote error={error} />
      <button type="submit" disabled={!name.trim() || busy} className={primaryButton}>حفظ</button>
    </form>
  );
}
