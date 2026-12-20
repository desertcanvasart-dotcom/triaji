import { NextRequest, NextResponse } from 'next/server';
import { authenticateDoctorAccount, getDoctorServiceClient } from '@/lib/auth/doctor-account';

export const dynamic = 'force-dynamic';

/** DELETE /api/doctor/price-items/[id] — the doctor removes an item from their price list. */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const locale = request.nextUrl.searchParams.get('locale') === 'en' ? 'en' : 'ar';
  const account = await authenticateDoctorAccount(request, { requireVerified: true });
  if (!account || !account.doctor_id) {
    return NextResponse.json({ error: locale === 'en' ? 'Not signed in' : 'غير مصرح. يرجى تسجيل الدخول' }, { status: 401 });
  }
  const { id } = await params;
  const { error } = await getDoctorServiceClient()
    .from('doctor_price_items')
    .delete()
    .eq('id', id)
    .eq('doctor_id', account.doctor_id);
  if (error) {
    console.error('[price-items] delete failed:', error.message);
    return NextResponse.json({ error: locale === 'en' ? 'Something went wrong, please try again' : 'حدث خطأ غير متوقع' }, { status: 500 });
  }
  return NextResponse.json({ success: true });
}
