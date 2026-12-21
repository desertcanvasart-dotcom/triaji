import { NextRequest, NextResponse } from 'next/server';
import { authenticateDoctorWorkspace, getDoctorServiceClient } from '@/lib/auth/doctor-account';
import { MSG_T, doctorContactFor, doctorContacts, isUuid, type Locale } from '@/lib/messages';

export const dynamic = 'force-dynamic';

/**
 * GET /api/doctor/messages/contacts?q= — the patients this doctor may message
 * (booked in the last year or upcoming, or followed). Phones are masked; the
 * search matches the name or the digits of the phone.
 */
export async function GET(request: NextRequest) {
  const locale: Locale = request.nextUrl.searchParams.get('locale') === 'en' ? 'en' : 'ar';
  const account = await authenticateDoctorWorkspace(request);
  if (!account) return NextResponse.json({ error: MSG_T.unauthorized[locale] }, { status: 401 });
  if (!account.doctor_id) return NextResponse.json({ error: MSG_T.noProfile[locale] }, { status: 400 });

  const single = request.nextUrl.searchParams.get('patient');
  if (single) {
    const c = isUuid(single) ? await doctorContactFor(getDoctorServiceClient(), account.doctor_id, single) : null;
    return NextResponse.json({
      contacts: c
        ? [{ patient_id: single, name: c.name, phone: `${c.phone.slice(0, 3)}****${c.phone.slice(-4)}`, last_visit: c.last_visit, followed: c.followed }]
        : [],
      total: c ? 1 : 0,
    });
  }

  const q = (request.nextUrl.searchParams.get('q') ?? '').trim().toLowerCase().slice(0, 60);
  const digits = q.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/\D/g, '');

  const contacts = await doctorContacts(getDoctorServiceClient(), account.doctor_id);
  const matches = contacts.filter(
    (c) => !q || (c.name ?? '').toLowerCase().includes(q) || (digits.length >= 3 && c.phone.includes(digits))
  );

  return NextResponse.json({
    contacts: matches.slice(0, 40).map((c) => ({
      patient_id: c.patient_id,
      name: c.name,
      phone: `${c.phone.slice(0, 3)}****${c.phone.slice(-4)}`,
      last_visit: c.last_visit,
      followed: c.followed,
    })),
    total: matches.length,
  });
}
