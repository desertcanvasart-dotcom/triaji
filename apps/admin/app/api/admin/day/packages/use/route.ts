import { NextRequest, NextResponse } from 'next/server';
import { authenticateAdmin, requireClinicAccess } from '@/lib/auth/api-auth';
import { createAdminClient } from '@/lib/supabase/server';
import { clinicToday } from '@/lib/clinic/today';
import { COLLECT_ROLES } from '@/lib/clinic/day';
import { PATIENT_PACKAGE_COLUMNS, toPatientPackage, usable } from '@/lib/clinic/packages';
import { normalizePatientPhone } from '@triaji/shared/constants/phone';

export const dynamic = 'force-dynamic';

/**
 * POST /api/admin/day/packages/use  { patient_package_id, queue_entry_id? | booking_id? }
 * Draw one session of a patient's package for a visit, instead of charging it.
 * The visit must belong to the same phone as the package.
 */
export async function POST(request: NextRequest) {
  const authResult = await authenticateAdmin(request);
  if (authResult instanceof NextResponse) return authResult;
  const { admin } = authResult;
  const clinicCheck = requireClinicAccess(admin);
  if (clinicCheck) return clinicCheck;
  if (!COLLECT_ROLES.includes(admin.role)) {
    return NextResponse.json({ error: 'حسابك مش مسموح له باستخدام الباقات.' }, { status: 403 });
  }
  const tenantId = admin.tenant_id;
  if (!tenantId) return NextResponse.json({ error: 'Tenant ID required' }, { status: 400 });

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const patientPackageId = typeof body.patient_package_id === 'string' ? body.patient_package_id : '';
  const queueEntryId = typeof body.queue_entry_id === 'string' ? body.queue_entry_id : null;
  const bookingId = !queueEntryId && typeof body.booking_id === 'string' ? body.booking_id : null;
  if (!patientPackageId || (!queueEntryId && !bookingId)) {
    return NextResponse.json({ error: 'patient_package_id and a visit are required' }, { status: 400 });
  }

  const supabase = createAdminClient();
  const { data: row } = await supabase
    .from('clinic_patient_packages')
    .select(PATIENT_PACKAGE_COLUMNS)
    .eq('id', patientPackageId)
    .eq('tenant_id', tenantId)
    .maybeSingle();
  if (!row) return NextResponse.json({ error: 'الباقة غير موجودة.' }, { status: 404 });
  const pkg = toPatientPackage(row as Record<string, unknown>);
  if (!usable(pkg)) {
    return NextResponse.json(
      { error: pkg.expired ? 'الباقة انتهت صلاحيتها.' : 'الباقة مفيهاش جلسات باقية.', code: 'unusable' },
      { status: 409 },
    );
  }

  // The visit, and whose it is.
  let visitPhone: string | null = null;
  if (queueEntryId) {
    const { data: entry } = await supabase
      .from('clinic_queue')
      .select('id, patient_phone')
      .eq('id', queueEntryId)
      .eq('tenant_id', tenantId)
      .maybeSingle();
    if (!entry) return NextResponse.json({ error: 'الزيارة غير موجودة.' }, { status: 404 });
    visitPhone = (entry.patient_phone as string | null) ?? null;
  } else {
    const { data: booking } = await supabase
      .from('bookings')
      .select('id, status, patients:patient_id(phone_number)')
      .eq('id', bookingId as string)
      .eq('tenant_id', tenantId)
      .maybeSingle();
    if (!booking) return NextResponse.json({ error: 'الحجز غير موجود.' }, { status: 404 });
    if (booking.status === 'cancelled') return NextResponse.json({ error: 'الحجز ملغي.' }, { status: 409 });
    const p = (Array.isArray(booking.patients) ? booking.patients[0] : booking.patients) as
      | { phone_number?: string | null }
      | null
      | undefined;
    visitPhone = p?.phone_number ?? null;
  }
  const normalized = visitPhone ? (normalizePatientPhone(visitPhone) ?? visitPhone) : null;
  if (!normalized || normalized !== pkg.patient_phone) {
    return NextResponse.json({ error: 'الباقة دي مش بتاعة المريض ده.', code: 'other_patient' }, { status: 409 });
  }

  // A visit that was already charged does not also take a session.
  const { data: charged } = await supabase
    .from('clinic_invoices')
    .select('id')
    .eq('tenant_id', tenantId)
    .eq(queueEntryId ? 'queue_entry_id' : 'booking_id', (queueEntryId ?? bookingId) as string)
    .neq('status', 'cancelled')
    .limit(1);
  if (charged && charged.length > 0) {
    return NextResponse.json({ error: 'الزيارة دي اتعمل لها فاتورة، مش هينفع تتحسب من الباقة.', code: 'charged' }, { status: 409 });
  }

  // Take the session only if nobody took one in between (two desks at once).
  const nextUsed = pkg.sessions_used + 1;
  const { data: bumped } = await supabase
    .from('clinic_patient_packages')
    .update({ sessions_used: nextUsed, status: nextUsed >= pkg.sessions_total ? 'completed' : 'active' })
    .eq('id', pkg.id)
    .eq('sessions_used', pkg.sessions_used)
    .select('id')
    .maybeSingle();
  if (!bumped) return NextResponse.json({ error: 'حصل تعديل على الباقة، حاول تاني.' }, { status: 409 });

  const { data: session, error } = await supabase
    .from('clinic_package_sessions')
    .insert({
      tenant_id: tenantId,
      patient_package_id: pkg.id,
      queue_entry_id: queueEntryId,
      booking_id: bookingId,
      session_number: nextUsed,
      used_on: clinicToday(),
      used_by: admin.id,
      used_by_name: admin.name ?? null,
    })
    .select('id, session_number')
    .single();
  if (error || !session) {
    // Most likely this visit already drew a session: give the session back.
    await supabase
      .from('clinic_patient_packages')
      .update({ sessions_used: pkg.sessions_used, status: 'active' })
      .eq('id', pkg.id)
      .eq('sessions_used', nextUsed);
    const duplicate = error?.code === '23505';
    return NextResponse.json(
      { error: duplicate ? 'الزيارة دي اتحسبت من باقة قبل كده.' : (error?.message ?? 'تعذّر تسجيل الجلسة.'), code: duplicate ? 'already_used' : undefined },
      { status: duplicate ? 409 : 500 },
    );
  }

  return NextResponse.json({ session, sessions_used: nextUsed, sessions_total: pkg.sessions_total });
}

/**
 * DELETE /api/admin/day/packages/use?session_id=…
 * Undo a session drawn by mistake: the session goes back to the package.
 */
export async function DELETE(request: NextRequest) {
  const authResult = await authenticateAdmin(request);
  if (authResult instanceof NextResponse) return authResult;
  const { admin } = authResult;
  const clinicCheck = requireClinicAccess(admin);
  if (clinicCheck) return clinicCheck;
  if (!COLLECT_ROLES.includes(admin.role)) {
    return NextResponse.json({ error: 'حسابك مش مسموح له باستخدام الباقات.' }, { status: 403 });
  }
  const tenantId = admin.tenant_id;
  const sessionId = request.nextUrl.searchParams.get('session_id');
  if (!tenantId || !sessionId) return NextResponse.json({ error: 'session_id is required' }, { status: 400 });

  const supabase = createAdminClient();
  const { data: session } = await supabase
    .from('clinic_package_sessions')
    .select('id, patient_package_id')
    .eq('id', sessionId)
    .eq('tenant_id', tenantId)
    .maybeSingle();
  if (!session) return NextResponse.json({ error: 'الجلسة غير موجودة.' }, { status: 404 });

  const { error } = await supabase.from('clinic_package_sessions').delete().eq('id', sessionId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Recount from what is left, so the package never drifts from its sessions.
  const { count } = await supabase
    .from('clinic_package_sessions')
    .select('id', { count: 'exact', head: true })
    .eq('patient_package_id', session.patient_package_id as string);
  await supabase
    .from('clinic_patient_packages')
    .update({ sessions_used: count ?? 0, status: 'active' })
    .eq('id', session.patient_package_id as string)
    .neq('status', 'cancelled');

  return NextResponse.json({ ok: true, sessions_used: count ?? 0 });
}
