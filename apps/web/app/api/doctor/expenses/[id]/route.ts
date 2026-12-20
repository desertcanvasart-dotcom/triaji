import { NextRequest, NextResponse } from 'next/server';
import { authenticateDoctorAccount, getDoctorServiceClient } from '@/lib/auth/doctor-account';
import { isUuid, parseExpense } from '@/lib/doctor/expenses';

export const dynamic = 'force-dynamic';

/**
 * PATCH / DELETE /api/doctor/expenses/[id] — the doctor corrects or removes one
 * of their expenses. PATCH with only { paid_egp } records a payment against it
 * without touching the rest.
 */

const T = {
  unauthorized: { ar: 'غير مصرح. يرجى تسجيل الدخول', en: 'Not signed in' },
  notFound: { ar: 'المصروف ده مش موجود', en: 'Expense not found' },
  title: { ar: 'اكتب المصروف ده على إيه', en: 'Say what the expense was for' },
  amount: { ar: 'المبلغ لازم يكون رقم أكبر من صفر', en: 'The amount must be a number above zero' },
  date: { ar: 'التاريخ مش صحيح (مينفعش يكون في المستقبل)', en: 'The date is not valid (it cannot be in the future)' },
  paid: { ar: 'المدفوع لازم يكون بين صفر وقيمة المصروف', en: 'The paid amount must be between zero and the expense amount' },
  vendor: { ar: 'المورّد ده مش موجود', en: 'Supplier not found' },
  failed: { ar: 'حدث خطأ غير متوقع', en: 'Something went wrong, please try again' },
} as const;

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  let locale: 'ar' | 'en' = 'ar';
  try {
    const { id } = await params;
    const body = (await request.json()) as Record<string, unknown>;
    locale = body.locale === 'en' ? 'en' : 'ar';
    const account = await authenticateDoctorAccount(request, { requireVerified: true });
    if (!account || !account.doctor_id) return NextResponse.json({ error: T.unauthorized[locale] }, { status: 401 });
    if (!isUuid(id)) return NextResponse.json({ error: T.notFound[locale] }, { status: 404 });

    const supabase = getDoctorServiceClient();

    // Payment only: check it against the stored amount.
    if (body.title === undefined && body.amount_egp === undefined && body.paid_egp !== undefined) {
      const { data: current } = await supabase
        .from('doctor_expenses')
        .select('amount_egp')
        .eq('id', id)
        .eq('doctor_id', account.doctor_id)
        .maybeSingle();
      if (!current) return NextResponse.json({ error: T.notFound[locale] }, { status: 404 });
      const paid = typeof body.paid_egp === 'number' ? body.paid_egp : parseFloat(String(body.paid_egp));
      if (!Number.isFinite(paid) || paid < 0 || paid > Number(current.amount_egp)) {
        return NextResponse.json({ error: T.paid[locale] }, { status: 400 });
      }
      const { error: payError } = await supabase
        .from('doctor_expenses')
        .update({ paid_egp: Math.round(paid * 100) / 100, updated_at: new Date().toISOString() })
        .eq('id', id)
        .eq('doctor_id', account.doctor_id);
      if (payError) throw new Error(payError.message);
      return NextResponse.json({ success: true });
    }

    const parsed = parseExpense(body);
    if (!parsed.ok) return NextResponse.json({ error: T[parsed.field][locale] }, { status: 400 });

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
      .update({ ...parsed.value, vendor_id: vendorId, updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('doctor_id', account.doctor_id)
      .select('id');
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) return NextResponse.json({ error: T.notFound[locale] }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[doctor/expenses] update failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: T.failed[locale] }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const locale = request.nextUrl.searchParams.get('locale') === 'en' ? 'en' : 'ar';
  try {
    const { id } = await params;
    const account = await authenticateDoctorAccount(request, { requireVerified: true });
    if (!account || !account.doctor_id) return NextResponse.json({ error: T.unauthorized[locale] }, { status: 401 });
    if (!isUuid(id)) return NextResponse.json({ error: T.notFound[locale] }, { status: 404 });

    const { data, error } = await getDoctorServiceClient()
      .from('doctor_expenses')
      .delete()
      .eq('id', id)
      .eq('doctor_id', account.doctor_id)
      .select('id');
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) return NextResponse.json({ error: T.notFound[locale] }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[doctor/expenses] delete failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: T.failed[locale] }, { status: 500 });
  }
}
