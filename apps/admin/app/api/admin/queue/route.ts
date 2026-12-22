import { normalizePatientPhone } from '@triaji/shared/constants/phone';
import { NextRequest, NextResponse } from 'next/server';
import { authenticateAdmin, requireClinicAccess, tenantScope } from '@/lib/auth/api-auth';
import { createAdminClient } from '@/lib/supabase/server';
import { assignQueueNumber } from '@/lib/clinic/queue-number';
import { sendQueueRegisteredNotification } from '@/lib/clinic/queue-notifications';
import { estimateWaitMinutes } from '@/lib/clinic/estimate-wait';
import { clinicToday } from '@/lib/clinic/today';
import { panelPlaces, type PanelPlace } from '@/lib/clinic/places';

export const dynamic = 'force-dynamic';

/**
 * GET /api/admin/queue — list queue entries for a doctor on a date.
 * `places`: the doctor's clinics here, when there are several to pick from.
 */
export async function GET(request: NextRequest) {
  const authResult = await authenticateAdmin(request);
  if (authResult instanceof NextResponse) return authResult;
  const { admin } = authResult;
  const clinicCheck = requireClinicAccess(admin);
  if (clinicCheck) return clinicCheck;

  const supabase = createAdminClient();
  const tenant = tenantScope(admin);
  const { searchParams } = request.nextUrl;

  const doctorId = searchParams.get('doctor_id');
  const date = searchParams.get('date') ?? clinicToday();
  const status = searchParams.get('status');

  if (!doctorId) {
    return NextResponse.json({ error: 'doctor_id is required' }, { status: 400 });
  }

  let query = supabase
    .from('clinic_queue')
    .select('*')
    .eq('doctor_id', doctorId)
    .eq('queue_date', date)
    .order('queue_number', { ascending: true });

  if (tenant) query = query.eq('tenant_id', tenant);
  if (status) query = query.eq('status', status);

  const [{ data, error }, rows] = await Promise.all([query, panelPlaces(supabase, doctorId, tenant)]);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const places: PanelPlace[] = rows.map((p) => ({ id: p.id, name_ar: p.name_ar, is_main: p.is_main }));
  return NextResponse.json({ entries: data, places });
}

/** POST /api/admin/queue — add patient to queue */
export async function POST(request: NextRequest) {
  const authResult = await authenticateAdmin(request);
  if (authResult instanceof NextResponse) return authResult;
  const { admin } = authResult;
  const clinicCheck = requireClinicAccess(admin);
  if (clinicCheck) return clinicCheck;

  const supabase = createAdminClient();
  const tenantId = admin.tenant_id;

  if (!tenantId) {
    return NextResponse.json({ error: 'Tenant ID required' }, { status: 400 });
  }

  const body = await request.json();
  const { doctor_id, patient_name_ar, chief_complaint_ar, source, booking_id, patient_id } = body;

  if (!doctor_id || !patient_name_ar) {
    return NextResponse.json({ error: 'doctor_id and patient_name_ar are required' }, { status: 400 });
  }

  // A walk-in must come with a phone: names repeat, the phone is what tells
  // two patients apart. Entries tied to a booking already have their patient.
  const isWalkIn = !booking_id && (source ?? 'walk_in') === 'walk_in';
  const normalizedPhone = normalizePatientPhone(body.patient_phone);
  if (isWalkIn && !normalizedPhone) {
    return NextResponse.json({ error: 'رقم هاتف المريض مطلوب ولازم يكون صحيح' }, { status: 400 });
  }
  const patient_phone: string | null =
    normalizedPhone ?? (typeof body.patient_phone === 'string' && body.patient_phone.trim() ? body.patient_phone.trim() : null);

  // The clinic the desk is at, for a doctor with several. Left out, the
  // database places the patient (booking's clinic, else the main one).
  const places = await panelPlaces(supabase, doctor_id, tenantId);
  const location: string | null = places.length > 1 && body.location_id ? String(body.location_id) : null;
  if (location && !places.some((p) => p.id === location)) {
    return NextResponse.json({ error: 'العيادة دي مش موجودة. حدّث الصفحة واختار تاني.' }, { status: 400 });
  }

  // Get next queue number
  const queueNumber = await assignQueueNumber(tenantId, doctor_id);

  // Insert queue entry
  const { data: entry, error } = await supabase
    .from('clinic_queue')
    .insert({
      tenant_id: tenantId,
      doctor_id,
      patient_name_ar,
      patient_phone: patient_phone ?? null,
      patient_id: patient_id ?? null,
      queue_number: queueNumber,
      source: source ?? 'walk_in',
      booking_id: booking_id ?? null,
      chief_complaint_ar: chief_complaint_ar ?? null,
      // Not the column default: CURRENT_DATE is UTC and lags Cairo after midnight
      queue_date: clinicToday(),
      ...(location ? { location_id: location } : {}),
    })
    .select()
    .single();

  if (error) {
    // Retry once on unique constraint violation (race condition)
    if (error.code === '23505') {
      const retryNumber = await assignQueueNumber(tenantId, doctor_id);
      const { data: retryEntry, error: retryError } = await supabase
        .from('clinic_queue')
        .insert({
          tenant_id: tenantId,
          doctor_id,
          patient_name_ar,
          patient_phone: patient_phone ?? null,
          patient_id: patient_id ?? null,
          queue_number: retryNumber,
          source: source ?? 'walk_in',
          booking_id: booking_id ?? null,
          chief_complaint_ar: chief_complaint_ar ?? null,
          queue_date: clinicToday(),
          ...(location ? { location_id: location } : {}),
        })
        .select()
        .single();

      if (retryError) {
        return NextResponse.json({ error: retryError.message }, { status: 500 });
      }

      return NextResponse.json({ entry: retryEntry, queueNumber: retryNumber });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Send WhatsApp notification if phone provided
  if (patient_phone) {
    // Get waiting count for estimated wait
    let ahead = supabase
      .from('clinic_queue')
      .select('*', { count: 'exact', head: true })
      .eq('tenant_id', tenantId)
      .eq('doctor_id', doctor_id)
      .eq('queue_date', clinicToday())
      .eq('status', 'waiting')
      .lt('queue_number', queueNumber);
    // Only the line at the patient's own clinic.
    if (places.length > 1 && entry.location_id) ahead = ahead.eq('location_id', entry.location_id);
    const { count } = await ahead;

    // Get tenant config for minutes per patient
    const { data: config } = await supabase
      .from('tenant_config')
      .select('estimated_minutes_per_patient')
      .eq('tenant_id', tenantId)
      .single();

    const minutesPerPatient = config?.estimated_minutes_per_patient ?? 15;
    const waitMinutes = estimateWaitMinutes(count ?? 0, minutesPerPatient);

    // Get doctor name
    const { data: doctor } = await supabase
      .from('doctors')
      .select('name_ar, title_ar')
      .eq('id', doctor_id)
      .single();

    // Get clinic name
    const { data: tenant } = await supabase
      .from('tenants')
      .select('name_ar')
      .eq('id', tenantId)
      .single();

    try {
      await sendQueueRegisteredNotification(patient_phone, queueNumber, waitMinutes);
    } catch {
      // Non-blocking — notification failure should not block queue add
    }
  }

  return NextResponse.json({ entry, queueNumber });
}
