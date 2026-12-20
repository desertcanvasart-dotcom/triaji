import { NextRequest, NextResponse } from 'next/server';
import { authenticateDoctorAccount, getDoctorServiceClient } from '@/lib/auth/doctor-account';
import { EXPENSE_CATEGORIES, cairoToday, generateDueExpenses, isExpenseCategory } from '@/lib/doctor/expenses';

export const dynamic = 'force-dynamic';

/**
 * Monthly budgets (migration 087): one spending limit per category, the same
 * every month. Doctor only.
 *
 * GET ?month=YYYY-MM — every category with its budget and what was actually
 *     spent in that month (default: this month).
 * PUT { budgets: { rent: 5000, supplies: '', … } } — sets the limits; an empty
 *     or zero value removes that category's budget.
 */

const T = {
  unauthorized: { ar: 'غير مصرح. يرجى تسجيل الدخول', en: 'Not signed in' },
  noProfile: { ar: 'حسابك لسه مش مربوط بملف طبيب', en: 'Your account is not linked to a doctor profile yet' },
  amount: { ar: 'الميزانية لازم تكون رقم موجب', en: 'A budget must be a positive number' },
  failed: { ar: 'حدث خطأ غير متوقع', en: 'Something went wrong, please try again' },
} as const;

const round = (n: number) => Math.round(n * 100) / 100;

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const locale = params.get('locale') === 'en' ? 'en' : 'ar';
  try {
    const account = await authenticateDoctorAccount(request, { requireVerified: true });
    if (!account) return NextResponse.json({ error: T.unauthorized[locale] }, { status: 401 });

    const today = cairoToday();
    const asked = params.get('month');
    const month = asked && /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) ? asked : today.slice(0, 7);
    const from = `${month}-01`;
    const [y, m] = month.split('-').map(Number) as [number, number];
    const to = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);

    const blank = EXPENSE_CATEGORIES.map((c) => ({ category: c.key as string, budget_egp: null as number | null, actual_egp: 0 }));
    if (!account.doctor_id) return NextResponse.json({ month, rows: blank, totals: { budget_egp: 0, actual_egp: 0 } });

    const supabase = getDoctorServiceClient();
    await generateDueExpenses(supabase, account.doctor_id);
    const [budgetsRes, spentRes] = await Promise.all([
      supabase.from('doctor_expense_budgets').select('category, amount_egp').eq('doctor_id', account.doctor_id),
      supabase.from('doctor_expenses').select('category, amount_egp').eq('doctor_id', account.doctor_id).gte('expense_date', from).lte('expense_date', to).limit(20000),
    ]);
    if (budgetsRes.error) throw new Error(budgetsRes.error.message);
    if (spentRes.error) throw new Error(spentRes.error.message);

    const budgets = new Map((budgetsRes.data ?? []).map((b) => [b.category as string, Number(b.amount_egp)]));
    const spent = new Map<string, number>();
    for (const e of spentRes.data ?? []) {
      const key = isExpenseCategory(e.category) ? e.category : 'other';
      spent.set(key, (spent.get(key) ?? 0) + Number(e.amount_egp));
    }
    const rows = EXPENSE_CATEGORIES.map((c) => ({
      category: c.key as string,
      budget_egp: budgets.get(c.key) ?? null,
      actual_egp: round(spent.get(c.key) ?? 0),
    }));
    return NextResponse.json({
      month,
      rows,
      totals: {
        budget_egp: round(rows.reduce((s, r) => s + (r.budget_egp ?? 0), 0)),
        actual_egp: round(rows.reduce((s, r) => s + r.actual_egp, 0)),
      },
    });
  } catch (err) {
    console.error('[expense-budgets] load failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: T.failed[locale] }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  let locale: 'ar' | 'en' = 'ar';
  try {
    const body = (await request.json()) as Record<string, unknown>;
    locale = body.locale === 'en' ? 'en' : 'ar';
    const account = await authenticateDoctorAccount(request, { requireVerified: true });
    if (!account) return NextResponse.json({ error: T.unauthorized[locale] }, { status: 401 });
    if (!account.doctor_id) return NextResponse.json({ error: T.noProfile[locale] }, { status: 400 });

    const input = (body.budgets && typeof body.budgets === 'object' ? body.budgets : {}) as Record<string, unknown>;
    const set: { doctor_id: string; category: string; amount_egp: number; updated_at: string }[] = [];
    const clear: string[] = [];
    const now = new Date().toISOString();
    for (const [category, raw] of Object.entries(input)) {
      if (!isExpenseCategory(category)) continue;
      if (raw == null || raw === '' || Number(raw) === 0) {
        clear.push(category);
        continue;
      }
      const amount = typeof raw === 'number' ? raw : parseFloat(String(raw));
      if (!Number.isFinite(amount) || amount < 0 || amount > 100_000_000) {
        return NextResponse.json({ error: T.amount[locale] }, { status: 400 });
      }
      set.push({ doctor_id: account.doctor_id, category, amount_egp: round(amount), updated_at: now });
    }

    const supabase = getDoctorServiceClient();
    if (set.length > 0) {
      const { error } = await supabase.from('doctor_expense_budgets').upsert(set, { onConflict: 'doctor_id,category' });
      if (error) throw new Error(error.message);
    }
    if (clear.length > 0) {
      const { error } = await supabase.from('doctor_expense_budgets').delete().eq('doctor_id', account.doctor_id).in('category', clear);
      if (error) throw new Error(error.message);
    }
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[expense-budgets] save failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: T.failed[locale] }, { status: 500 });
  }
}
