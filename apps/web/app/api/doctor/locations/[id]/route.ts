import { NextRequest, NextResponse } from 'next/server';
import { authenticateDoctorAccount, getDoctorServiceClient } from '@/lib/auth/doctor-account';
import {
  LOCATION_COLUMNS,
  LOCATION_ERRORS as E,
  cleanLocation,
  placeFutureSlots,
  remarkPlaceSlots,
  syncLetterhead,
} from '@/lib/doctor/locations';
import { askedFacility } from '@/lib/doctor/facilities';

export const dynamic = 'force-dynamic';

/**
 * One place in عياداتي (migration 094). Doctor only.
 * PATCH  — edit fields; { make_main: true } makes it the main place;
 *          { is_active: false } turns it off (never the main place).
 * DELETE — remove it (never the main place).
 */

type Locale = 'ar' | 'en';
type Params = { params: Promise<{ id: string }> };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function own(request: NextRequest, id: string) {
  const account = await authenticateDoctorAccount(request, { requireVerified: true });
  if (!account || !account.doctor_id) return { account: null, place: null };
  if (!UUID_RE.test(id)) return { account, place: null };
  const { data } = await getDoctorServiceClient()
    .from('doctor_locations')
    .select('id, tenant_id, is_main, is_active, patients_per_slot')
    .eq('id', id)
    .eq('doctor_id', account.doctor_id)
    .maybeSingle();
  return { account, place: data as { id: string; tenant_id: string | null; is_main: boolean; is_active: boolean; patients_per_slot: number } | null };
}

export async function PATCH(request: NextRequest, { params }: Params) {
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const locale: Locale = body['locale'] === 'en' ? 'en' : 'ar';
  try {
    const { id } = await params;
    const { account, place } = await own(request, id);
    if (!account) return NextResponse.json({ error: E.unauthorized[locale] }, { status: 401 });
    if (!place) return NextResponse.json({ error: E.notFound[locale] }, { status: 404 });

    const clean = cleanLocation(body, true);
    if (!clean.ok) return NextResponse.json({ error: E[clean.error][locale] }, { status: 400 });
    const row: Record<string, unknown> = { ...clean.row };

    const makeMain = body['make_main'] === true && !place.is_main;
    if ('is_active' in body) {
      if (typeof body['is_active'] !== 'boolean') return NextResponse.json({ error: E.failed[locale] }, { status: 400 });
      if (body['is_active'] === false && (place.is_main || makeMain)) {
        return NextResponse.json({ error: E.mainOff[locale] }, { status: 409 });
      }
      row['is_active'] = body['is_active'];
    }

    const supabase = getDoctorServiceClient();
    const doctorId = account.doctor_id as string;

    const facility = await askedFacility(supabase, doctorId, body, place.tenant_id);
    if (facility === false) return NextResponse.json({ error: E.facility[locale] }, { status: 403 });
    if (facility !== undefined) row['tenant_id'] = facility;

    // A clinic with upcoming slots stays on: patients could still book them.
    if (row['is_active'] === false && place.is_active && (await placeFutureSlots(supabase, id)) > 0) {
      return NextResponse.json({ error: E.hasSlots[locale] }, { status: 409 });
    }

    if (Object.keys(row).length > 0) {
      const { error } = await supabase
        .from('doctor_locations')
        .update({ ...row, updated_at: new Date().toISOString() })
        .eq('id', id)
        .eq('doctor_id', doctorId);
      if (error) throw new Error(error.message);
    }

    if (makeMain) {
      // One main per doctor (unique index): unset the old one, then set this
      // one. The trigger copies the new main onto the doctor's public fields.
      const { data: oldMain } = await supabase
        .from('doctor_locations')
        .select('id')
        .eq('doctor_id', doctorId)
        .eq('is_main', true)
        .maybeSingle();
      const { error: offError } = await supabase
        .from('doctor_locations')
        .update({ is_main: false })
        .eq('doctor_id', doctorId)
        .eq('is_main', true);
      if (offError) throw new Error(offError.message);
      const { error: onError } = await supabase
        .from('doctor_locations')
        .update({ is_main: true, is_active: true, updated_at: new Date().toISOString() })
        .eq('id', id)
        .eq('doctor_id', doctorId);
      if (onError) {
        // Put the old main back rather than leave the doctor without one.
        if (oldMain?.id) {
          await supabase.from('doctor_locations').update({ is_main: true }).eq('id', oldMain.id).eq('doctor_id', doctorId);
        }
        throw new Error(onError.message);
      }
    }

    if (place.is_main || makeMain) await syncLetterhead(supabase, doctorId);

    // Patients per slot changed: open or close this clinic's future slots to match.
    const perSlot = row['patients_per_slot'];
    if (typeof perSlot === 'number' && perSlot !== place.patients_per_slot) {
      await remarkPlaceSlots(supabase, doctorId, { id, is_main: place.is_main || makeMain }, perSlot);
    }

    const { data, error } = await supabase
      .from('doctor_locations')
      .select(LOCATION_COLUMNS)
      .eq('doctor_id', doctorId)
      .order('is_main', { ascending: false })
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true });
    if (error) throw new Error(error.message);
    return NextResponse.json({ success: true, locations: data ?? [] });
  } catch (err) {
    console.error('[doctor/locations] save failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: E.failed[locale] }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: Params) {
  const locale: Locale = request.nextUrl.searchParams.get('locale') === 'en' ? 'en' : 'ar';
  try {
    const { id } = await params;
    const { account, place } = await own(request, id);
    if (!account) return NextResponse.json({ error: E.unauthorized[locale] }, { status: 401 });
    if (!place) return NextResponse.json({ error: E.notFound[locale] }, { status: 404 });
    if (place.is_main) return NextResponse.json({ error: E.mainDelete[locale] }, { status: 409 });

    const supabase = getDoctorServiceClient();
    if ((await placeFutureSlots(supabase, id)) > 0) {
      return NextResponse.json({ error: E.hasSlots[locale] }, { status: 409 });
    }
    const { count: bookings } = await supabase
      .from('bookings')
      .select('id', { count: 'exact', head: true })
      .eq('location_id', id);
    if ((bookings ?? 0) > 0) return NextResponse.json({ error: E.hasBookings[locale] }, { status: 409 });

    const { error } = await supabase
      .from('doctor_locations')
      .delete()
      .eq('id', id)
      .eq('doctor_id', account.doctor_id as string);
    if (error) throw new Error(error.message);
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[doctor/locations] delete failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: E.failed[locale] }, { status: 500 });
  }
}
