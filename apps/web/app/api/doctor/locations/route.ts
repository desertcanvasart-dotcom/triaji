import { NextRequest, NextResponse } from 'next/server';
import { authenticateDoctorAccount, getDoctorServiceClient } from '@/lib/auth/doctor-account';
import { LOCATION_COLUMNS, LOCATION_ERRORS as E, MAX_LOCATIONS, cleanLocation } from '@/lib/doctor/locations';
import { askedFacility, doctorFacilities } from '@/lib/doctor/facilities';

export const dynamic = 'force-dynamic';

/**
 * عياداتي (migration 094). Doctor only.
 * GET  — the doctor's places (main first), the governorate list and the
 *        facilities the doctor belongs to (a place can be linked to one).
 * POST — add a place (up to MAX_LOCATIONS). A new place is never main.
 */

type Locale = 'ar' | 'en';

export async function GET(request: NextRequest) {
  const locale: Locale = request.nextUrl.searchParams.get('locale') === 'en' ? 'en' : 'ar';
  try {
    const account = await authenticateDoctorAccount(request, { requireVerified: true });
    if (!account || !account.doctor_id) return NextResponse.json({ error: E.unauthorized[locale] }, { status: 401 });
    const supabase = getDoctorServiceClient();
    const [placesRes, govRes, facilities] = await Promise.all([
      supabase
        .from('doctor_locations')
        .select(LOCATION_COLUMNS)
        .eq('doctor_id', account.doctor_id)
        .order('is_main', { ascending: false })
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: true }),
      supabase.from('governorates').select('id, name_ar, name_en').order('name_ar'),
      doctorFacilities(supabase, account.doctor_id),
    ]);
    if (placesRes.error) throw new Error(placesRes.error.message);
    return NextResponse.json({
      locations: placesRes.data ?? [],
      governorates: govRes.data ?? [],
      facilities,
      max: MAX_LOCATIONS,
    });
  } catch (err) {
    console.error('[doctor/locations] load failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: E.failed[locale] }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const locale: Locale = body['locale'] === 'en' ? 'en' : 'ar';
  try {
    const account = await authenticateDoctorAccount(request, { requireVerified: true });
    if (!account || !account.doctor_id) return NextResponse.json({ error: E.unauthorized[locale] }, { status: 401 });

    const clean = cleanLocation(body, false);
    if (!clean.ok) return NextResponse.json({ error: E[clean.error][locale] }, { status: 400 });

    const supabase = getDoctorServiceClient();
    const { count } = await supabase
      .from('doctor_locations')
      .select('id', { count: 'exact', head: true })
      .eq('doctor_id', account.doctor_id);
    if ((count ?? 0) >= MAX_LOCATIONS) return NextResponse.json({ error: E.limit[locale] }, { status: 409 });

    const facility = await askedFacility(supabase, account.doctor_id, body, null);
    if (facility === false) return NextResponse.json({ error: E.facility[locale] }, { status: 403 });

    const { data, error } = await supabase
      .from('doctor_locations')
      .insert({ ...clean.row, tenant_id: facility ?? null, doctor_id: account.doctor_id, is_main: false, is_active: true, sort_order: count ?? 0 })
      .select(LOCATION_COLUMNS)
      .single();
    if (error) throw new Error(error.message);
    return NextResponse.json({ success: true, location: data }, { status: 201 });
  } catch (err) {
    console.error('[doctor/locations] add failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: E.failed[locale] }, { status: 500 });
  }
}
