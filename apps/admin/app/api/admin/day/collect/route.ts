import { NextRequest, NextResponse } from 'next/server';
import { authenticateAdmin, requireClinicAccess } from '@/lib/auth/api-auth';
import { createAdminClient } from '@/lib/supabase/server';
import { clinicToday } from '@/lib/clinic/today';
import { COLLECT_ROLES, PAYMENT_METHODS } from '@/lib/clinic/day';

export const dynamic = 'force-dynamic';

/**
 * POST /api/admin/day/collect
 * { queue_entry_id? , booking_id?, amount_egp, payment_method }
 * Take the money for one visit from the day view: issues a paid one-line
 * invoice tied to the queue entry / appointment. Patient, doctor and visit
 * type come from that row on the server, not from the browser.
 */
export async function POST(request: NextRequest) {
  const authResult = await authenticateAdmin(request);
  if (authResult instanceof NextResponse) return authResult;
  const { admin } = authResult;
  const clinicCheck = requireClinicAccess(admin);
  if (clinicCheck) return clinicCheck;
  if (!COLLECT_ROLES.includes(admin.role)) {
    return NextResponse.json({ error: 'حسابك مش مسموح له بالتحصيل.' }, { status: 403 });
  }

  const tenantId = admin.tenant_id;
  if (!tenantId) return NextResponse.json({ error: 'Tenant ID required' }, { status: 400 });

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const queueEntryId = typeof body.queue_entry_id === 'string' ? body.queue_entry_id : null;
  let bookingId = typeof body.booking_id === 'string' ? body.booking_id : null;
  const amount = Math.round(Number(body.amount_egp) * 100) / 100;
  const method = typeof body.payment_method === 'string' ? body.payment_method : 'cash';

  if (!queueEntryId && !bookingId) {
    return NextResponse.json({ error: 'queue_entry_id or booking_id is required' }, { status: 400 });
  }
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) {
    return NextResponse.json({ error: 'اكتب مبلغ صحيح.' }, { status: 400 });
  }
  if (!PAYMENT_METHODS.some((m) => m.code === method)) {
    return NextResponse.json({ error: 'طريقة الدفع غير معروفة.' }, { status: 400 });
  }

  const supabase = createAdminClient();

  let doctorId: string | null = null;
  let patientId: string | null = null;
  let patientName = 'مريض';
  let visitTypeId: string | null = null;

  if (queueEntryId) {
    const { data: entry } = await supabase
      .from('clinic_queue')
      .select('id, doctor_id, patient_id, patient_name_ar, booking_id, visit_type_id')
      .eq('id', queueEntryId)
      .eq('tenant_id', tenantId)
      .maybeSingle();
    if (!entry) return NextResponse.json({ error: 'الزيارة غير موجودة.' }, { status: 404 });
    doctorId = entry.doctor_id as string;
    patientId = (entry.patient_id as string | null) ?? null;
    patientName = (entry.patient_name_ar as string) || patientName;
    visitTypeId = (entry.visit_type_id as string | null) ?? null;
    bookingId = (entry.booking_id as string | null) ?? null;
  } else if (bookingId) {
    const { data: booking } = await supabase
      .from('bookings')
      .select('id, doctor_id, patient_id, status, patients:patient_id(name_ar)')
      .eq('id', bookingId)
      .eq('tenant_id', tenantId)
      .maybeSingle();
    if (!booking) return NextResponse.json({ error: 'الحجز غير موجود.' }, { status: 404 });
    if (booking.status === 'cancelled') {
      return NextResponse.json({ error: 'الحجز ملغي.' }, { status: 409 });
    }
    const p = (Array.isArray(booking.patients) ? booking.patients[0] : booking.patients) as
      | { name_ar?: string | null }
      | null
      | undefined;
    doctorId = booking.doctor_id as string;
    patientId = (booking.patient_id as string | null) ?? null;
    patientName = p?.name_ar || patientName;
  }

  // One paid invoice per visit: a second click, or a second desk, must not charge twice.
  let paidQuery = supabase
    .from('clinic_invoices')
    .select('id')
    .eq('tenant_id', tenantId)
    .eq('status', 'paid')
    .limit(1);
  paidQuery = queueEntryId
    ? paidQuery.eq('queue_entry_id', queueEntryId)
    : paidQuery.eq('booking_id', bookingId as string);
  const { data: alreadyPaid } = await paidQuery;
  if (alreadyPaid && alreadyPaid.length > 0) {
    return NextResponse.json({ error: 'الزيارة دي اتحصّلت قبل كده.', code: 'paid' }, { status: 409 });
  }

  let description = 'كشف';
  if (visitTypeId) {
    const { data: type } = await supabase
      .from('doctor_visit_types')
      .select('name_ar')
      .eq('id', visitTypeId)
      .maybeSingle();
    if (type?.name_ar) description = type.name_ar as string;
  }

  const { data: invoiceNumber, error: rpcError } = await supabase.rpc('next_invoice_number', {
    p_tenant_id: tenantId,
  });
  if (rpcError) {
    return NextResponse.json({ error: `Failed to generate invoice number: ${rpcError.message}` }, { status: 500 });
  }

  const { data: invoice, error } = await supabase
    .from('clinic_invoices')
    .insert({
      tenant_id: tenantId,
      patient_name_ar: patientName,
      patient_id: patientId,
      doctor_id: doctorId,
      invoice_number: invoiceNumber,
      line_items: [{ description, qty: 1, unit_price_egp: amount }],
      subtotal_egp: amount,
      discount_egp: 0,
      insurance_covered: 0,
      patient_pays_egp: amount,
      status: 'paid',
      payment_method: method,
      paid_at: new Date().toISOString(),
      queue_entry_id: queueEntryId,
      booking_id: bookingId,
      visit_type_id: visitTypeId,
      created_by: admin.id,
      invoice_date: clinicToday(),
    })
    .select('id, invoice_number, status, patient_pays_egp, payment_method')
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ invoice });
}
