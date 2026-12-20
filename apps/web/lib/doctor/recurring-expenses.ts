/** Recurring expenses (migration 087): messages and checks shared by the routes. */

import { cairoToday, isDay, isExpenseCategory, isFrequency, type ExpenseCategory, type Frequency } from '@/lib/doctor/expenses';

export const MAX_RECURRING = 50;

export const RECURRING_T = {
  unauthorized: { ar: 'غير مصرح. يرجى تسجيل الدخول', en: 'Not signed in' },
  noProfile: { ar: 'حسابك لسه مش مربوط بملف طبيب', en: 'Your account is not linked to a doctor profile yet' },
  title: { ar: 'اكتب المصروف ده على إيه', en: 'Say what the expense is for' },
  amount: { ar: 'المبلغ لازم يكون رقم أكبر من صفر', en: 'The amount must be a number above zero' },
  date: { ar: 'تاريخ التشغيل القادم مش صحيح', en: 'The next run date is not valid' },
  vendor: { ar: 'المورّد ده مش موجود', en: 'Supplier not found' },
  limit: { ar: `الحد الأقصى ${MAX_RECURRING} مصروف متكرر`, en: `You can save up to ${MAX_RECURRING} recurring expenses` },
  notFound: { ar: 'المصروف المتكرر ده مش موجود', en: 'Recurring expense not found' },
  failed: { ar: 'حدث خطأ غير متوقع', en: 'Something went wrong, please try again' },
} as const;

export interface RecurringInput {
  title: string;
  amount_egp: number;
  category: ExpenseCategory;
  frequency: Frequency;
  next_run: string;
  active: boolean;
}

export function parseRecurring(body: Record<string, unknown>): { ok: true; value: RecurringInput } | { ok: false; field: 'title' | 'amount' | 'date' } {
  const title = typeof body.title === 'string' ? body.title.trim().replace(/\s+/g, ' ').slice(0, 160) : '';
  if (!title) return { ok: false, field: 'title' };
  const amount = typeof body.amount_egp === 'number' ? body.amount_egp : parseFloat(String(body.amount_egp ?? ''));
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000_000) return { ok: false, field: 'amount' };
  const today = cairoToday();
  const next = body.next_run == null || body.next_run === '' ? today : body.next_run;
  // Up to a year back (to catch up a few missed months) and five years ahead.
  const y = Number(today.slice(0, 4));
  if (!isDay(next) || next < `${y - 1}${today.slice(4)}` || next > `${y + 5}${today.slice(4)}`) return { ok: false, field: 'date' };
  return {
    ok: true,
    value: {
      title,
      amount_egp: Math.round(amount * 100) / 100,
      category: isExpenseCategory(body.category) ? body.category : 'other',
      frequency: isFrequency(body.frequency) ? body.frequency : 'monthly',
      next_run: next,
      active: body.active !== false,
    },
  };
}
