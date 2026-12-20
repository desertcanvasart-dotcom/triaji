/** Suppliers (migration 087): messages and checks shared by the supplier routes. */

import { isVendorKind } from '@/lib/doctor/expenses';

export const MAX_VENDORS = 200;

export const VENDOR_T = {
  unauthorized: { ar: 'غير مصرح. يرجى تسجيل الدخول', en: 'Not signed in' },
  noProfile: { ar: 'حسابك لسه مش مربوط بملف طبيب', en: 'Your account is not linked to a doctor profile yet' },
  name: { ar: 'اكتب اسم المورّد', en: 'Name the supplier' },
  balance: { ar: 'الرصيد الافتتاحي لازم يكون رقم موجب', en: 'The opening balance must be a positive number' },
  duplicate: { ar: 'فيه مورّد بنفس الاسم', en: 'A supplier with this name already exists' },
  limit: { ar: `الحد الأقصى ${MAX_VENDORS} مورّد`, en: `You can save up to ${MAX_VENDORS} suppliers` },
  notFound: { ar: 'المورّد ده مش موجود', en: 'Supplier not found' },
  failed: { ar: 'حدث خطأ غير متوقع', en: 'Something went wrong, please try again' },
} as const;

export const round = (n: number) => Math.round(n * 100) / 100;

/** Validates a supplier body; returns the clean row or the field at fault. */
export function parseVendor(body: Record<string, unknown>) {
  const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().replace(/\s+/g, ' ').slice(0, max) : null);
  const name = text(body.name, 120);
  if (!name) return { ok: false as const, field: 'name' as const };
  let opening = 0;
  if (body.opening_balance_egp != null && body.opening_balance_egp !== '') {
    opening = typeof body.opening_balance_egp === 'number' ? body.opening_balance_egp : parseFloat(String(body.opening_balance_egp));
    if (!Number.isFinite(opening) || opening < 0 || opening > 100_000_000) return { ok: false as const, field: 'balance' as const };
  }
  return {
    ok: true as const,
    value: {
      name,
      kind: isVendorKind(body.kind) ? body.kind : 'supplier',
      phone: text(body.phone, 30),
      email: text(body.email, 120),
      opening_balance_egp: round(opening),
      notes: text(body.notes, 500),
    },
  };
}
