import { NextRequest, NextResponse } from 'next/server';
import { authenticateDoctorWorkspace, getDoctorServiceClient } from '@/lib/auth/doctor-account';
import { cairoToday } from '@/lib/doctor/queue';
import { workDay } from '@/lib/doctor/work-place';

export const dynamic = 'force-dynamic';

/**
 * GET /api/doctor/work-place?location= — the "I'm at" switcher: the doctor's
 * active clinics, the one today's slots point to, and the one in use.
 * Doctor or assistant.
 */
export async function GET(request: NextRequest) {
  const account = await authenticateDoctorWorkspace(request);
  if (!account?.doctor_id) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const wd = await workDay(
    getDoctorServiceClient(),
    account.doctor_id,
    request.nextUrl.searchParams.get('location'),
    cairoToday()
  );
  return NextResponse.json({
    place_id: wd.place?.id ?? null,
    today_place_id: wd.today_place_id,
    several: wd.several,
    places: wd.places,
  });
}
