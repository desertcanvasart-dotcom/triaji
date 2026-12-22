import type { InvoiceClaimStatus } from '@triaji/shared/lib/billing/insurance-claim';

/** Labels and small helpers shared by the clinic's three insurance-claim screens. */

export const CLAIM_BADGES: Record<InvoiceClaimStatus, { label: string; className: string }> = {
  unassigned: { label: 'من غير شركة', className: 'bg-rose-100 text-rose-700' },
  pending: { label: 'لسه ما اتبعتتش', className: 'bg-amber-100 text-amber-800' },
  submitted: { label: 'اتبعتت', className: 'bg-blue-100 text-blue-700' },
  partial: { label: 'اتسدد جزء', className: 'bg-teal-100 text-teal-800' },
  paid: { label: 'اتسددت', className: 'bg-green-100 text-green-700' },
  rejected: { label: 'مرفوضة', className: 'bg-gray-200 text-gray-700' },
};

export const money = (n: number) =>
  `${n.toLocaleString('ar-EG-u-nu-latn', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} ج.م`;

export const inputClass =
  'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-transparent focus:ring-2 focus:ring-teal-500 disabled:bg-gray-50 disabled:text-gray-500';

export interface InsurerOption {
  name: string;
  provider_code: string | null;
  /** The share this insurer usually covers, per doctor id. */
  coverage: Record<string, number>;
}

/** The option a typed or picked insurer name stands for, if it is on the list. */
export const findInsurer = (options: InsurerOption[], name: string) =>
  options.find((o) => o.name.toLowerCase() === name.trim().toLowerCase()) ?? null;

export const insurerBody = (options: InsurerOption[], name: string) => ({
  name: name.trim(),
  provider_code: findInsurer(options, name)?.provider_code ?? null,
});

/** GET or POST JSON; throws with the server's own message. */
export async function claimsRequest<T>(path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/admin/invoices/claims${path}`, {
      cache: 'no-store',
      ...(body === undefined
        ? {}
        : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
  } catch {
    throw new Error('تعذّر الاتصال');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'حصل خطأ، حاول تاني.');
  return data as T;
}
