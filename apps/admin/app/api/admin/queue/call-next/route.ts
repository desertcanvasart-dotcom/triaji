import { NextRequest, NextResponse } from 'next/server';
import { authenticateAdmin, requireClinicAccess, tenantScope } from '@/lib/auth/api-auth';
import { createAdminClient } from '@/lib/supabase/server';
import { sendCalledNotification, sendAlmostNextNotification } from '@/lib/clinic/queue-notifications';
import { clinicToday } from '@/lib/clinic/today';
import { atPlace, panelPlaces, placeOf } from '@/lib/clinic/places';

export const dynamic = 'force-dynamic';

/**
 * POST /api/admin/queue/call-next — { doctor_id, location_id? }
 * Call the next waiting patient. For a doctor with several clinics,
 * `location_id` keeps it to the clinic the desk is at.
 */
export async function POST(request: NextRequest) {
  const authResult = await authenticateAdmin(request);
  if (authResult instanceof NextResponse) return authResult;
  const { admin } = authResult;
  const clinicCheck = requireClinicAccess(admin);
  if (clinicCheck) return clinicCheck;

  const supabase = createAdminClient();
  const tenant = tenantScope(admin);
  const body = await request.json();
  const { doctor_id } = body;

  if (!doctor_id) {
    return NextResponse.json({ error: 'doctor_id is required' }, { status: 400 });
  }

  const today = clinicToday();

  const places = await panelPlaces(supabase, doctor_id, tenant);
  const location: string | null = places.length > 1 && body.location_id ? String(body.location_id) : null;
  if (location && !places.some((p) => p.id === location)) {
    return NextResponse.json({ error: 'unknown clinic', message: 'العيادة دي مش موجودة. حدّث الصفحة واختار تاني.' }, { status: 400 });
  }

  // Find next waiting patient (lowest queue_number with status 'waiting')
  let query = supabase
    .from('clinic_queue')
    .select('*')
    .eq('doctor_id', doctor_id)
    .eq('queue_date', today)
    .eq('status', 'waiting')
    .order('queue_number', { ascending: true });

  if (tenant) query = query.eq('tenant_id', tenant);

  const { data: allWaiting, error } = await query;

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const waiting = (allWaiting ?? []).filter((e) => atPlace(places, location, e.location_id));
  if (waiting.length === 0) {
    return NextResponse.json({ error: 'No waiting patients', message: 'لا يوجد مرضى في الانتظار' }, { status: 404 });
  }

  const calledEntry = waiting[0];

  // "Almost next" goes to the next patient at the same clinic: a doctor with
  // several has patients waiting in different places.
  const clinicOf = (e: { location_id?: string | null }) => placeOf(places, e.location_id)?.id ?? null;
  const nextInLine = waiting.slice(1).find((e) => clinicOf(e) === clinicOf(calledEntry)) ?? null;

  // Update called entry
  const { data: updated, error: updateError } = await supabase
    .from('clinic_queue')
    .update({ status: 'called', called_at: new Date().toISOString() })
    .eq('id', calledEntry.id)
    .select()
    .single();

  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }

  // Get doctor + clinic info for notifications
  const [doctorRes, tenantRes, roomRes] = await Promise.all([
    supabase.from('doctors').select('name_ar, title_ar').eq('id', doctor_id).single(),
    supabase.from('tenants').select('name_ar').eq('id', calledEntry.tenant_id).single(),
    supabase.from('clinic_rooms').select('name_ar').eq('doctor_id', doctor_id).eq('tenant_id', calledEntry.tenant_id).eq('is_active', true).single(),
  ]);

  const doctorName = doctorRes.data?.name_ar ?? '';
  const doctorTitle = doctorRes.data?.title_ar ?? 'د.';
  const clinicName = tenantRes.data?.name_ar ?? '';
  const roomInfo = roomRes.data?.name_ar ?? '';

  // Send "called" notification to the called patient
  if (calledEntry.patient_phone) {
    try {
      await sendCalledNotification(calledEntry.patient_phone, roomInfo);
    } catch {
      // Non-blocking
    }
  }

  // Send "almost next" notification to the 2nd-in-line patient
  if (nextInLine?.patient_phone) {
    try {
      await sendAlmostNextNotification(nextInLine.patient_phone);
    } catch {
      // Non-blocking
    }
  }

  return NextResponse.json({ entry: updated });
}
