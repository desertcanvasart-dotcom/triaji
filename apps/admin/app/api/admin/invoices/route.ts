import { NextRequest, NextResponse } from 'next/server';
import { authenticateAdmin, requireClinicAccess, tenantScope } from '@/lib/auth/api-auth';
import { createAdminClient } from '@/lib/supabase/server';
import { clinicToday } from '@/lib/clinic/today';
import { insurerFor, isUuid, parseInsurerChoice } from '@/lib/clinic/claims';

export const dynamic = 'force-dynamic';

/** GET /api/admin/invoices — list invoices with filters */
export async function GET(request: NextRequest) {
  const authResult = await authenticateAdmin(request);
  if (authResult instanceof NextResponse) return authResult;
  const { admin } = authResult;
  const clinicCheck = requireClinicAccess(admin);
  if (clinicCheck) return clinicCheck;

  const supabase = createAdminClient();
  const tenant = tenantScope(admin);
  const { searchParams } = request.nextUrl;

  const date = searchParams.get('date');
  const dateFrom = searchParams.get('date_from');
  const dateTo = searchParams.get('date_to');
  const doctorId = searchParams.get('doctor_id');
  const status = searchParams.get('status');
  const page = parseInt(searchParams.get('page') ?? '1', 10);
  const limit = parseInt(searchParams.get('limit') ?? '20', 10);
  const offset = (page - 1) * limit;

  let query = supabase
    .from('clinic_invoices')
    .select('*, doctors:doctors(name_ar, name_en)', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (tenant) query = query.eq('tenant_id', tenant);
  if (date) query = query.eq('invoice_date', date);
  if (dateFrom) query = query.gte('invoice_date', dateFrom);
  if (dateTo) query = query.lte('invoice_date', dateTo);
  if (doctorId) query = query.eq('doctor_id', doctorId);
  if (status) query = query.eq('status', status);

  const { data, error, count } = await query;

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ invoices: data, total: count, page, limit });
}

/** POST /api/admin/invoices — create a new invoice */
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
  const {
    patient_name_ar, doctor_id, line_items,
    discount_egp = 0, insurance_covered = 0,
    payment_method, queue_entry_id, booking_id,
    patient_id, notes_ar, status: invoiceStatus,
  } = body;

  if (!patient_name_ar || !doctor_id || !line_items) {
    return NextResponse.json({ error: 'patient_name_ar, doctor_id, and line_items are required' }, { status: 400 });
  }

  // Generate invoice number
  const { data: invoiceNumber, error: rpcError } = await supabase.rpc('next_invoice_number', {
    p_tenant_id: tenantId,
  });

  if (rpcError) {
    return NextResponse.json({ error: `Failed to generate invoice number: ${rpcError.message}` }, { status: 500 });
  }

  // Calculate subtotal
  const subtotal = (line_items as Array<{ qty: number; unit_price_egp: number }>)
    .reduce((sum, item) => sum + (item.qty * item.unit_price_egp), 0);

  const patientPays = Math.max(0, subtotal - discount_egp - insurance_covered);

  // The company the insurance share is on, so the claim is not left without one.
  // Only for a doctor of this clinic; a failure here never blocks the invoice.
  let insurerId: string | null = null;
  let visitTypeId: string | null = null;
  try {
    const { data: own } = await supabase.from('doctors').select('id').eq('id', doctor_id).eq('tenant_id', tenantId).maybeSingle();
    const choice = parseInsurerChoice(body.insurer);
    if (own && choice && Number(insurance_covered) > 0) {
      const found = await insurerFor(supabase, doctor_id, choice);
      if ('id' in found) insurerId = found.id;
    }
    if (own && isUuid(body.visit_type_id)) {
      const { data: type } = await supabase.from('doctor_visit_types').select('id').eq('id', body.visit_type_id).eq('doctor_id', doctor_id).maybeSingle();
      visitTypeId = (type?.id as string | undefined) ?? null;
    }
  } catch (err) {
    console.error('[invoices] insurer link failed:', err instanceof Error ? err.message : err);
  }

  const { data: invoice, error: insertError } = await supabase
    .from('clinic_invoices')
    .insert({
      tenant_id: tenantId,
      patient_name_ar,
      doctor_id,
      invoice_number: invoiceNumber,
      line_items,
      subtotal_egp: subtotal,
      discount_egp,
      insurance_covered,
      patient_pays_egp: patientPays,
      status: invoiceStatus ?? 'draft',
      payment_method: payment_method ?? null,
      paid_at: invoiceStatus === 'paid' ? new Date().toISOString() : null,
      queue_entry_id: queue_entry_id ?? null,
      booking_id: booking_id ?? null,
      patient_id: patient_id ?? null,
      notes_ar: notes_ar ?? null,
      ...(insurerId ? { insurer_id: insurerId } : {}),
      ...(visitTypeId ? { visit_type_id: visitTypeId } : {}),
      created_by: admin.id,
      // Not the column default: CURRENT_DATE is UTC and lags Cairo after midnight
      invoice_date: clinicToday(),
    })
    .select()
    .single();

  if (insertError) {
    return NextResponse.json({ error: insertError.message }, { status: 500 });
  }

  return NextResponse.json({ invoice });
}
