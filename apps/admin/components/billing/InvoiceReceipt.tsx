import {
  receiptDate,
  receiptLabel,
  receiptMethod,
  receiptMoney,
  receiptStatus,
  type Receipt,
  type ReceiptLabel,
  type ReceiptLang,
} from '@triaji/shared/lib/billing/receipt';
import PrintButton from './PrintButton';

/**
 * One invoice laid out for paper. On screen it covers the page it sits in; when
 * printed, everything except the receipt is hidden, so it prints cleanly from
 * inside any layout (and "Save as PDF" in the print dialog gives the PDF).
 */
export default function InvoiceReceipt({ receipt, lang, backHref }: { receipt: Receipt; lang: ReceiptLang; backHref: string }) {
  const t = (k: ReceiptLabel) => receiptLabel(k, lang);
  const money = (n: number) => receiptMoney(n, lang);
  const r = receipt;
  const cancelled = r.status === 'cancelled';

  return (
    <div dir={lang === 'ar' ? 'rtl' : 'ltr'} className="invoice-receipt fixed inset-0 z-50 overflow-auto bg-gray-100 text-gray-900">
      <style>{`
        @media print {
          @page { size: A5; margin: 10mm; }
          body * { visibility: hidden !important; }
          .invoice-receipt, .invoice-receipt * { visibility: visible !important; }
          .invoice-receipt { position: absolute !important; inset: 0 !important; overflow: visible !important; background: #fff !important; }
          .invoice-receipt .no-print { display: none !important; }
          .invoice-receipt .sheet { box-shadow: none !important; margin: 0 !important; max-width: none !important; padding: 0 !important; }
        }
      `}</style>

      <div className="no-print sticky top-0 z-10 flex items-center justify-between gap-3 bg-white/95 border-b border-gray-200 px-4 py-3">
        <a href={backHref} className="text-sm font-medium text-gray-600 hover:text-gray-900">
          {lang === 'ar' ? '→' : '←'} {t('back')}
        </a>
        <PrintButton label={t('print')} />
      </div>

      <div className="sheet mx-auto my-6 max-w-xl bg-white p-8 shadow-sm">
        <header className="flex items-start justify-between gap-4 border-b border-gray-200 pb-4">
          <div>
            <h1 className="relative ps-4 text-xl font-bold text-ink before:absolute before:start-0 before:top-1 before:bottom-1 before:w-1.5 before:rounded-full before:bg-gradient-to-b before:from-teal-400 before:to-teal-700 before:content-['']">
              <bdi>{r.clinic_name ?? r.doctor_name ?? t('receipt')}</bdi>
            </h1>
            {r.clinic_address && <p className="mt-1 text-xs text-gray-500">{r.clinic_address}</p>}
            {r.clinic_phone && (
              <p className="text-xs text-gray-500">
                <bdi dir="ltr">{r.clinic_phone}</bdi>
              </p>
            )}
          </div>
          <div className="text-end">
            <p className="text-sm font-semibold text-teal-600">{t('receipt')}</p>
            <p className={`mt-1 inline-block rounded px-2 py-0.5 text-xs font-medium ${
              r.status === 'paid' ? 'bg-emerald-50 text-emerald-700' : cancelled ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-700'
            }`}>
              {receiptStatus(r.status, lang)}
            </p>
          </div>
        </header>

        <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
          <Field label={t('number')}><bdi dir="ltr" className="font-mono">{r.invoice_number}</bdi></Field>
          <Field label={t('date')}>{receiptDate(r.invoice_date, lang)}</Field>
          <Field label={t('patient')}><bdi>{r.patient_name}</bdi></Field>
          {r.patient_phone && <Field label={t('phone')}><bdi dir="ltr">{r.patient_phone}</bdi></Field>}
          {r.doctor_name && <Field label={t('doctor')}><bdi>{r.doctor_name}</bdi></Field>}
          {r.visit_type && <Field label={t('visitType')}><bdi>{r.visit_type}</bdi></Field>}
        </dl>

        <table className="mt-5 w-full text-sm">
          <thead>
            <tr className="border-y border-gray-200 text-xs text-gray-500">
              <th className="py-2 text-start font-medium">{t('item')}</th>
              <th className="py-2 text-center font-medium">{t('qty')}</th>
              <th className="py-2 text-end font-medium">{t('price')}</th>
              <th className="py-2 text-end font-medium">{t('total')}</th>
            </tr>
          </thead>
          <tbody>
            {r.lines.map((line, i) => (
              <tr key={i} className="border-b border-gray-100">
                <td className="py-2"><bdi>{line.description}</bdi></td>
                <td className="py-2 text-center">{line.qty.toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-US')}</td>
                <td className="py-2 text-end whitespace-nowrap">{money(line.unit_price_egp)}</td>
                <td className="py-2 text-end whitespace-nowrap">{money(line.total_egp)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-4 ms-auto w-full max-w-xs space-y-1 text-sm">
          <Total label={t('subtotal')} value={money(r.subtotal_egp)} />
          {r.discount_egp > 0 && (
            <Total label={r.discount_reason ? `${t('discount')} (${r.discount_reason})` : t('discount')} value={`− ${money(r.discount_egp)}`} />
          )}
          {r.insurance_egp > 0 && <Total label={t('insurance')} value={`− ${money(r.insurance_egp)}`} />}
          <Total label={t('patientPays')} value={money(r.patient_pays_egp)} strong />
          {!cancelled && <Total label={t('paid')} value={money(r.paid_egp)} />}
          {!cancelled && r.remaining_egp > 0 && <Total label={t('remaining')} value={money(r.remaining_egp)} strong warn />}
        </div>

        {r.payments.length > 1 && (
          <div className="mt-5 text-xs text-gray-600">
            <p className="font-medium text-gray-500">{t('payments')}</p>
            <ul className="mt-1 space-y-0.5">
              {r.payments.map((p, i) => (
                <li key={i} className="flex justify-between gap-3">
                  <span>{receiptDate(p.date, lang)} · {receiptMethod(p.method, lang)}</span>
                  <span className="whitespace-nowrap">{money(p.amount_egp)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {r.notes && (
          <p className="mt-5 text-xs text-gray-600">
            <span className="font-medium text-gray-500">{t('notes')}: </span>
            {r.notes}
          </p>
        )}

        <p className="mt-8 border-t border-gray-100 pt-3 text-center text-xs text-gray-400">{t('thanks')}</p>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-gray-500">{label}</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}

function Total({ label, value, strong, warn }: { label: string; value: string; strong?: boolean; warn?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 ${strong ? 'border-t border-gray-200 pt-1 font-bold' : ''} ${warn ? 'text-amber-700' : ''}`}>
      <span>{label}</span>
      <span className="whitespace-nowrap">{value}</span>
    </div>
  );
}
