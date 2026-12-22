import { NextRequest, NextResponse } from 'next/server';
import { authenticateDoctorWorkspace, getDoctorServiceClient } from '@/lib/auth/doctor-account';
import { cairoToday } from '@/lib/doctor/queue';
import { workDay } from '@/lib/doctor/work-place';
import { createDisplayToken } from '@/lib/display-token';

export const dynamic = 'force-dynamic';

/**
 * GET /api/doctor/display-link?locale=&location= — the signed-in doctor's waiting-room screen URL.
 * With several clinics the link is for one of them: `location`, else today's.
 */
export async function GET(request: NextRequest) {
  const locale = request.nextUrl.searchParams.get('locale') === 'en' ? 'en' : 'ar';
  const account = await authenticateDoctorWorkspace(request);
  if (!account || !account.doctor_id) {
    return NextResponse.json({ error: locale === 'en' ? 'Not signed in' : 'غير مصرح' }, { status: 401 });
  }

  const wd = await workDay(
    getDoctorServiceClient(),
    account.doctor_id,
    request.nextUrl.searchParams.get('location'),
    cairoToday()
  );
  const place = wd.several ? wd.place : null;
  return NextResponse.json({
    path: `/${locale}/display/${createDisplayToken(account.doctor_id, place?.id)}`,
    place: place ? { name_ar: place.name_ar, name_en: place.name_en } : null,
  });
}
