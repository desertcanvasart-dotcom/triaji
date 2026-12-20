import { NextRequest, NextResponse } from 'next/server';
import { authenticateDoctorAccount, getDoctorServiceClient } from '@/lib/auth/doctor-account';
import { isUuid } from '@/lib/doctor/expenses';
import { VENDOR_T, parseVendor } from '@/lib/doctor/expense-vendors';

export const dynamic = 'force-dynamic';

/**
 * PATCH / DELETE /api/doctor/expense-vendors/[id]. Deleting a supplier keeps
 * their expenses; those simply lose the link.
 */

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  let locale: 'ar' | 'en' = 'ar';
  try {
    const { id } = await params;
    const body = (await request.json()) as Record<string, unknown>;
    locale = body.locale === 'en' ? 'en' : 'ar';
    const account = await authenticateDoctorAccount(request, { requireVerified: true });
    if (!account || !account.doctor_id) return NextResponse.json({ error: VENDOR_T.unauthorized[locale] }, { status: 401 });
    if (!isUuid(id)) return NextResponse.json({ error: VENDOR_T.notFound[locale] }, { status: 404 });

    const parsed = parseVendor(body);
    if (!parsed.ok) return NextResponse.json({ error: VENDOR_T[parsed.field][locale] }, { status: 400 });

    const { data, error } = await getDoctorServiceClient()
      .from('doctor_vendors')
      .update(parsed.value)
      .eq('id', id)
      .eq('doctor_id', account.doctor_id)
      .select('id');
    if (error) {
      if (error.code === '23505') return NextResponse.json({ error: VENDOR_T.duplicate[locale] }, { status: 409 });
      throw new Error(error.message);
    }
    if (!data || data.length === 0) return NextResponse.json({ error: VENDOR_T.notFound[locale] }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[expense-vendors] update failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: VENDOR_T.failed[locale] }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const locale = request.nextUrl.searchParams.get('locale') === 'en' ? 'en' : 'ar';
  try {
    const { id } = await params;
    const account = await authenticateDoctorAccount(request, { requireVerified: true });
    if (!account || !account.doctor_id) return NextResponse.json({ error: VENDOR_T.unauthorized[locale] }, { status: 401 });
    if (!isUuid(id)) return NextResponse.json({ error: VENDOR_T.notFound[locale] }, { status: 404 });

    const { data, error } = await getDoctorServiceClient()
      .from('doctor_vendors')
      .delete()
      .eq('id', id)
      .eq('doctor_id', account.doctor_id)
      .select('id');
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) return NextResponse.json({ error: VENDOR_T.notFound[locale] }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[expense-vendors] delete failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: VENDOR_T.failed[locale] }, { status: 500 });
  }
}
