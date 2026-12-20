/**
 * Practice expenses (migration 086): the fixed list of categories and the
 * checks shared by the API routes.
 */

export const EXPENSE_CATEGORIES = [
  { key: 'rent', icon: '🏠', ar: 'إيجار', en: 'Rent' },
  { key: 'salaries', icon: '👥', ar: 'رواتب وأجور', en: 'Salaries & wages' },
  { key: 'utilities', icon: '💡', ar: 'مرافق (كهرباء، مياه، نت)', en: 'Utilities' },
  { key: 'supplies', icon: '📦', ar: 'مستلزمات ومستهلكات', en: 'Supplies & consumables' },
  { key: 'equipment', icon: '🩻', ar: 'أجهزة ومعدات', en: 'Equipment' },
  { key: 'maintenance', icon: '🔧', ar: 'صيانة', en: 'Maintenance' },
  { key: 'lab_fees', icon: '🧪', ar: 'أتعاب معامل', en: 'Lab fees' },
  { key: 'marketing', icon: '📣', ar: 'تسويق وإعلانات', en: 'Marketing' },
  { key: 'software', icon: '💻', ar: 'برامج واشتراكات', en: 'Software & subscriptions' },
  { key: 'taxes', icon: '🧾', ar: 'ضرائب ورسوم', en: 'Taxes & fees' },
  { key: 'other', icon: '🗂', ar: 'أخرى', en: 'Other' },
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number]['key'];

const KEYS = new Set<string>(EXPENSE_CATEGORIES.map((c) => c.key));
export const isExpenseCategory = (v: unknown): v is ExpenseCategory => typeof v === 'string' && KEYS.has(v);

export function expenseCategoryLabel(key: string, lang: 'ar' | 'en'): string {
  const found = EXPENSE_CATEGORIES.find((c) => c.key === key) ?? EXPENSE_CATEGORIES[EXPENSE_CATEGORIES.length - 1]!;
  return `${found.icon} ${found[lang]}`;
}

export const isDay = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

export function cairoToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

/** True when the query failed only because migration 086 is not applied yet. */
export const expensesTableMissing = (error: { code?: string; message?: string } | null): boolean =>
  !!error && (error.code === '42P01' || error.code === 'PGRST205' || /doctor_expenses/.test(error.message ?? ''));

export interface ExpenseInput {
  expense_date: string;
  title: string;
  category: ExpenseCategory;
  amount_egp: number;
  /** How much of it has been paid: 0 = unpaid, amount = paid, between = part-paid. */
  paid_egp: number;
  paid_to: string | null;
  notes: string | null;
}

export type ExpenseStatus = 'paid' | 'partial' | 'unpaid';
export const EXPENSE_STATUSES: ExpenseStatus[] = ['unpaid', 'partial', 'paid'];
export const expenseStatus = (amount: number, paid: number): ExpenseStatus =>
  paid >= amount ? 'paid' : paid > 0 ? 'partial' : 'unpaid';

export const VENDOR_KINDS = [
  { key: 'supplier', ar: 'مورّد', en: 'Supplier' },
  { key: 'lab', ar: 'معمل', en: 'Lab' },
  { key: 'landlord', ar: 'مالك العقار', en: 'Landlord' },
  { key: 'utility', ar: 'مرافق', en: 'Utility' },
  { key: 'staff', ar: 'موظف', en: 'Staff member' },
  { key: 'government', ar: 'جهة حكومية', en: 'Government body' },
  { key: 'other', ar: 'أخرى', en: 'Other' },
] as const;
export const isVendorKind = (v: unknown): v is (typeof VENDOR_KINDS)[number]['key'] =>
  typeof v === 'string' && VENDOR_KINDS.some((k) => k.key === v);

export const FREQUENCIES = [
  { key: 'weekly', ar: 'أسبوعي', en: 'Weekly' },
  { key: 'monthly', ar: 'شهري', en: 'Monthly' },
  { key: 'quarterly', ar: 'ربع سنوي', en: 'Quarterly' },
  { key: 'yearly', ar: 'سنوي', en: 'Yearly' },
] as const;
export type Frequency = (typeof FREQUENCIES)[number]['key'];
export const isFrequency = (v: unknown): v is Frequency => typeof v === 'string' && FREQUENCIES.some((f) => f.key === v);

/** The run after `day` for a frequency. Month steps keep the day of month, clamped to the month's length. */
export function nextRun(day: string, frequency: Frequency): string {
  const d = new Date(`${day}T00:00:00Z`);
  if (frequency === 'weekly') {
    d.setUTCDate(d.getUTCDate() + 7);
    return d.toISOString().slice(0, 10);
  }
  const months = frequency === 'monthly' ? 1 : frequency === 'quarterly' ? 3 : 12;
  const dayOfMonth = d.getUTCDate();
  const first = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(dayOfMonth, last));
  return first.toISOString().slice(0, 10);
}

export const isUuid = (v: unknown): v is string =>
  typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

interface Db {
  // The service client; typed loosely because these tables are not in the generated types.
  from: (table: string) => any;
}

/** Most runs one template may catch up on in one go (two years of monthly rent). */
const MAX_CATCH_UP = 24;

/**
 * Creates the expenses that recurring templates owe up to today, and moves
 * each template on. Safe to call on every page load: a template is advanced
 * with a compare-and-set on next_run, and its expense is only written by the
 * caller that won, so two tabs opening at once never create the same one twice.
 * Generated expenses start unpaid. Returns how many were created.
 */
export async function generateDueExpenses(supabase: Db, doctorId: string): Promise<number> {
  const today = cairoToday();
  const { data: due, error } = await supabase
    .from('doctor_recurring_expenses')
    .select('id, title, category, amount_egp, vendor_id, frequency, next_run')
    .eq('doctor_id', doctorId)
    .eq('active', true)
    .lte('next_run', today)
    .limit(100);
  if (error || !due) return 0;

  let created = 0;
  for (const tpl of due as { id: string; title: string; category: string; amount_egp: number; vendor_id: string | null; frequency: Frequency; next_run: string }[]) {
    let run = tpl.next_run;
    for (let i = 0; i < MAX_CATCH_UP && run <= today; i++) {
      const following = nextRun(run, tpl.frequency);
      const { data: won } = await supabase
        .from('doctor_recurring_expenses')
        .update({ next_run: following })
        .eq('id', tpl.id)
        .eq('next_run', run)
        .select('id');
      if (!won || won.length === 0) break; // another request is handling this template
      const { error: insertError } = await supabase.from('doctor_expenses').insert({
        doctor_id: doctorId,
        expense_date: run,
        title: tpl.title,
        category: tpl.category,
        amount_egp: tpl.amount_egp,
        paid_egp: 0,
        vendor_id: tpl.vendor_id,
        recurring_id: tpl.id,
      });
      if (insertError) {
        console.error('[expenses] recurring insert failed:', insertError.message);
        break;
      }
      created++;
      run = following;
    }
  }
  return created;
}

/** Validates a request body. Returns the clean row, or the name of the field that is wrong. */
export function parseExpense(body: Record<string, unknown>): { ok: true; value: ExpenseInput } | { ok: false; field: 'title' | 'amount' | 'date' | 'paid' } {
  const title = typeof body.title === 'string' ? body.title.trim().replace(/\s+/g, ' ').slice(0, 160) : '';
  if (!title) return { ok: false, field: 'title' };
  const amount = typeof body.amount_egp === 'number' ? body.amount_egp : parseFloat(String(body.amount_egp ?? ''));
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000_000) return { ok: false, field: 'amount' };
  const today = cairoToday();
  const date = body.expense_date == null || body.expense_date === '' ? today : body.expense_date;
  // Nothing dated in the future, nothing older than ten years: both are almost always typos.
  if (!isDay(date) || date > today || date < `${Number(today.slice(0, 4)) - 10}${today.slice(4)}`) return { ok: false, field: 'date' };
  const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
  const total = Math.round(amount * 100) / 100;
  // No paid amount given means the money has already gone out, the common case.
  let paid = total;
  if (body.paid_egp != null && body.paid_egp !== '') {
    paid = typeof body.paid_egp === 'number' ? body.paid_egp : parseFloat(String(body.paid_egp));
    if (!Number.isFinite(paid) || paid < 0 || paid > total) return { ok: false, field: 'paid' };
    paid = Math.round(paid * 100) / 100;
  }
  return {
    ok: true,
    value: {
      expense_date: date,
      title,
      category: isExpenseCategory(body.category) ? body.category : 'other',
      amount_egp: total,
      paid_egp: paid,
      paid_to: text(body.paid_to, 120),
      notes: text(body.notes, 500),
    },
  };
}
