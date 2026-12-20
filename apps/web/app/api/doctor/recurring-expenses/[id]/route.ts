import { NextRequest, NextResponse } from 'next/server';
import { authenticateDoctorAccount, getDoctorServiceClient } from '@/lib/auth/doctor-account';
import { isUuid } from '@/lib/doctor/expenses';
import { RECURRING_T as T, parseRecurring } from '@/lib/doctor/recurring-expenses';

export const dynamic = 'force-dynamic';

/**
 * PATCH / DELETE /api/doctor/recurring-expenses/[id]. PATCH with only
 * { active } pauses or resumes a template. Deleting one keeps the expenses it
 * already created.
 */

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
    let update: Record<string, unknown>;
    if (body.title === undefined && typeof body.active === 'boolean') {
      update = { active: body.active };
    } else {
      const parsed = parseRecurring(body);
      if (!parsed.ok) return NextResponse.json({ error: T[parsed.field][locale] }, { status: 400 });
      let vendorId: string | null = null;
      if (body.vendor_id) {
        const { data: owned } = isUuid(body.vendor_id)
          ? await supabase.from('doctor_vendors').select('id').eq('id', body.vendor_id).eq('doctor_id', account.doctor_id).maybeSingle()
          : { data: null };
        if (!owned) return NextResponse.json({ error: T.vendor[locale] }, { status: 400 });
        vendorId = owned.id as string;
      }
      update = { ...parsed.value, vendor_id: vendorId };
    }

    const { data, error } = await supabase
      .from('doctor_recurring_expenses')
      .update(update)
      .eq('id', id)
      .eq('doctor_id', account.doctor_id)
      .select('id');
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) return NextResponse.json({ error: T.notFound[locale] }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[recurring-expenses] update failed:', err instanceof Error ? err.message : err);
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
      .from('doctor_recurring_expenses')
      .delete()
      .eq('id', id)
      .eq('doctor_id', account.doctor_id)
      .select('id');
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) return NextResponse.json({ error: T.notFound[locale] }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[recurring-expenses] delete failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: T.failed[locale] }, { status: 500 });
  }
}
