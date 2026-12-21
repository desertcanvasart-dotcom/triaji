import { NextRequest, NextResponse } from 'next/server';
import { authenticateDoctorAccount, getDoctorServiceClient } from '@/lib/auth/doctor-account';
import { INS_T, isUuid } from '@/lib/doctor/insurers';

export const dynamic = 'force-dynamic';

/**
 * DELETE /api/doctor/insurer-payments/[id] — undo a payment recorded by
 * mistake. Its split across claims goes with it, so those claims are owed
 * again. Doctor only.
 */

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const locale = request.nextUrl.searchParams.get('locale') === 'en' ? 'en' : 'ar';
  try {
    const { id } = await params;
    const account = await authenticateDoctorAccount(request, { requireVerified: true });
    if (!account) return NextResponse.json({ error: INS_T.unauthorized[locale] }, { status: 401 });
    if (!account.doctor_id || !isUuid(id)) return NextResponse.json({ error: INS_T.notFound[locale] }, { status: 404 });

    const { data, error } = await getDoctorServiceClient()
      .from('doctor_insurer_payments')
      .delete()
      .eq('id', id)
      .eq('doctor_id', account.doctor_id)
      .select('id');
    if (error) throw new Error(error.message);
    if (!data?.length) return NextResponse.json({ error: INS_T.notFound[locale] }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[insurer-payments] delete failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: INS_T.failed[locale] }, { status: 500 });
  }
}
