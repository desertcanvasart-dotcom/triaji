import { NextRequest, NextResponse } from 'next/server';
import { authenticateDoctorAccount, getDoctorServiceClient } from '@/lib/auth/doctor-account';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_STATUSES,
  cairoToday,
  expenseCategoryLabel,
  expenseStatus,
  expensesTableMissing,
  generateDueExpenses,
  isDay,
  isExpenseCategory,
  isUuid,
  parseExpense,
  type ExpenseStatus,
} from '@/lib/doctor/expenses';

export const dynamic = 'force-dynamic';

/**
 * Practice expenses (migration 086). Doctor only: this is the owner's money,
 * not front-desk work.
 *
 * GET  ?from&to&category&status&vendor&format=csv — expenses in a period
 *      (default: this month), newest first, with total / paid / remaining and
 *      a split by category. Recurring expenses that have fallen due are
 *      created first (migration 087).
 * POST { title, amount_egp, paid_egp?, expense_date?, category?, vendor_id?,
 *        paid_to?, notes? } — paid_egp defaults to the full amount.
 */

const MAX_DAYS = 366;
const MAX_ROWS = 2000;

const T = {
  unauthorized: { ar: 'غير مصرح. يرجى تسجيل الدخول', en: 'Not signed in' },
  noProfile: { ar: 'حسابك لسه مش مربوط بملف طبيب', en: 'Your account is not linked to a doctor profile yet' },
  range: { ar: 'الفترة لازم تكون سنة أو أقل', en: 'Pick a period of one year or less' },
  title: { ar: 'اكتب المصروف ده على إيه', en: 'Say what the expense was for' },
  amount: { ar: 'المبلغ لازم يكون رقم أكبر من صفر', en: 'The amount must be a number above zero' },
  date: { ar: 'التاريخ مش صحيح (مينفعش يكون في المستقبل)', en: 'The date is not valid (it cannot be in the future)' },
  paid: { ar: 'المدفوع لازم يكون بين صفر وقيمة المصروف', en: 'The paid amount must be between zero and the expense amount' },
  vendor: { ar: 'المورّد ده مش موجود', en: 'Supplier not found' },
  notReady: { ar: 'المصروفات لسه مش متفعّلة', en: 'Expenses are not switched on yet' },
  failed: { ar: 'حدث خطأ غير متوقع', en: 'Something went wrong, please try again' },
} as const;

const round = (n: number) => Math.round(n * 100) / 100;
/** One CSV cell; a leading = + - @ is neutralised so a spreadsheet never runs it as a formula. */
const cell = (v: unknown) => {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const locale = params.get('locale') === 'en' ? 'en' : 'ar';
  try {
    const account = await authenticateDoctorAccount(request, { requireVerified: true });
    if (!account) return NextResponse.json({ error: T.unauthorized[locale] }, { status: 401 });

    const today = cairoToday();
    const to = isDay(params.get('to')) ? (params.get('to') as string) : today;
    const from = isDay(params.get('from')) ? (params.get('from') as string) : `${today.slice(0, 8)}01`;
    const days = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000) + 1;
    if (days < 1 || days > MAX_DAYS) return NextResponse.json({ error: T.range[locale] }, { status: 400 });
    const category = params.get('category');

    const status = params.get('status');
    const vendor = params.get('vendor');

    const empty = { from, to, available: true, has_profile: !!account.doctor_id, items: [], total_egp: 0, paid_egp: 0, remaining_egp: 0, by_category: [], generated: 0 };
    if (!account.doctor_id) return NextResponse.json(empty);

    const supabase = getDoctorServiceClient();
    const generated = await generateDueExpenses(supabase, account.doctor_id);

    let query = supabase
      .from('doctor_expenses')
      .select('id, expense_date, title, category, amount_egp, paid_egp, vendor_id, recurring_id, paid_to, notes, doctor_vendors(name)')
      .eq('doctor_id', account.doctor_id)
      .gte('expense_date', from)
      .lte('expense_date', to)
      .order('expense_date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(MAX_ROWS);
    if (isExpenseCategory(category)) query = query.eq('category', category);
    if (isUuid(vendor)) query = query.eq('vendor_id', vendor);

    const { data, error } = await query;
    if (error) {
      if (expensesTableMissing(error)) return NextResponse.json({ ...empty, available: false });
      throw new Error(error.message);
    }

    const all = ((data ?? []) as Record<string, unknown>[]).map((r) => {
      const amount = Number(r.amount_egp);
      const paid = Number(r.paid_egp);
      const v = Array.isArray(r.doctor_vendors) ? r.doctor_vendors[0] : r.doctor_vendors;
      return {
        id: r.id as string,
        expense_date: r.expense_date as string,
        title: r.title as string,
        category: r.category as string,
        amount_egp: amount,
        paid_egp: paid,
        remaining_egp: round(amount - paid),
        status: expenseStatus(amount, paid),
        vendor_id: (r.vendor_id as string | null) ?? null,
        vendor_name: ((v as { name?: string } | null)?.name as string | undefined) ?? null,
        recurring: !!r.recurring_id,
        paid_to: (r.paid_to as string | null) ?? null,
        notes: (r.notes as string | null) ?? null,
      };
    });
    // Status is derived from two columns, so it is filtered here rather than in the query.
    const items = EXPENSE_STATUSES.includes(status as ExpenseStatus) ? all.filter((i) => i.status === status) : all;

    if (params.get('format') === 'csv') {
      const head =
        locale === 'en'
          ? ['Date', 'Expense', 'Category', 'Amount (EGP)', 'Paid (EGP)', 'Remaining (EGP)', 'Supplier', 'Paid to', 'Notes']
          : ['التاريخ', 'المصروف', 'الفئة', 'المبلغ (ج.م)', 'المدفوع (ج.م)', 'المتبقي (ج.م)', 'المورّد', 'مدفوع إلى', 'ملاحظات'];
      const lines = [
        head.map(cell).join(','),
        ...items.map((i) =>
          [
            i.expense_date,
            i.title,
            expenseCategoryLabel(i.category, locale).replace(/^\S+\s/, ''),
            i.amount_egp.toFixed(2),
            i.paid_egp.toFixed(2),
            i.remaining_egp.toFixed(2),
            i.vendor_name,
            i.paid_to,
            i.notes,
          ]
            .map(cell)
            .join(',')
        ),
      ];
      // BOM so Excel reads the Arabic as UTF-8.
      return new NextResponse(`\uFEFF${lines.join('\r\n')}\r\n`, {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="expenses-${from}-to-${to}.csv"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    const sums = new Map<string, number>();
    for (const i of items) sums.set(i.category, (sums.get(i.category) ?? 0) + i.amount_egp);
    return NextResponse.json({
      from,
      to,
      available: true,
      has_profile: true,
      items,
      generated,
      total_egp: round(items.reduce((s, i) => s + i.amount_egp, 0)),
      paid_egp: round(items.reduce((s, i) => s + i.paid_egp, 0)),
      remaining_egp: round(items.reduce((s, i) => s + i.remaining_egp, 0)),
      by_category: EXPENSE_CATEGORIES.filter((c) => sums.has(c.key))
        .map((c) => ({ category: c.key, total_egp: round(sums.get(c.key) ?? 0) }))
        .sort((a, b) => b.total_egp - a.total_egp),
    });
  } catch (err) {
    console.error('[doctor/expenses] list failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: T.failed[locale] }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  let locale: 'ar' | 'en' = 'ar';
  try {
    const body = (await request.json()) as Record<string, unknown>;
    locale = body.locale === 'en' ? 'en' : 'ar';
    const account = await authenticateDoctorAccount(request, { requireVerified: true });
    if (!account) return NextResponse.json({ error: T.unauthorized[locale] }, { status: 401 });
    if (!account.doctor_id) return NextResponse.json({ error: T.noProfile[locale] }, { status: 400 });

    const parsed = parseExpense(body);
    if (!parsed.ok) return NextResponse.json({ error: T[parsed.field][locale] }, { status: 400 });

    const supabase = getDoctorServiceClient();
    let vendorId: string | null = null;
    if (body.vendor_id) {
      const { data: owned } = isUuid(body.vendor_id)
        ? await supabase.from('doctor_vendors').select('id').eq('id', body.vendor_id).eq('doctor_id', account.doctor_id).maybeSingle()
        : { data: null };
      if (!owned) return NextResponse.json({ error: T.vendor[locale] }, { status: 400 });
      vendorId = owned.id as string;
    }

    const { data, error } = await supabase
      .from('doctor_expenses')
      .insert({ doctor_id: account.doctor_id, ...parsed.value, vendor_id: vendorId })
      .select('id')
      .single();
    if (error) {
      if (expensesTableMissing(error)) return NextResponse.json({ error: T.notReady[locale] }, { status: 503 });
      throw new Error(error.message);
    }
    return NextResponse.json({ success: true, id: data.id }, { status: 201 });
  } catch (err) {
    console.error('[doctor/expenses] create failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: T.failed[locale] }, { status: 500 });
  }
}
