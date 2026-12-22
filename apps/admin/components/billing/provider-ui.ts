import type { CollectMethod, ProviderKind } from '@/lib/billing/provider-invoices';

/** Labels and helpers shared by the lab and pharmacy invoice screens. */

export const COLLECT_METHODS: CollectMethod[] = ['cash', 'card', 'bank_transfer'];
export const METHOD_LABELS: Record<string, string> = {
  cash: 'كاش',
  card: 'كارت',
  bank_transfer: 'تحويل بنكي',
  insurance: 'تأمين',
  online: 'أونلاين',
};

export const egp = (n: number) =>
  `${n.toLocaleString('ar-EG-u-nu-latn', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} ج.م`;

export const inputClass =
  'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-transparent focus:ring-2 focus:ring-teal-500 disabled:bg-gray-50';

/** Calls the invoices API; throws with the server's own message. */
export async function invoiceRequest<T>(kind: ProviderKind, path: string, method = 'GET', body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/admin/${kind}/invoices${path}`, {
      method,
      cache: 'no-store',
      ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
  } catch {
    throw new Error('تعذّر الاتصال');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'حصل خطأ، حاول تاني.');
  return data as T;
}
