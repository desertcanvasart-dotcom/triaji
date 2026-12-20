import { NextRequest, NextResponse } from 'next/server';
import { authenticateAdmin, requireClinicAccess } from '@/lib/auth/api-auth';
import { createAdminClient } from '@/lib/supabase/server';
import { clinicToday } from '@/lib/clinic/today';
import { COLLECT_ROLES, PAYMENT_METHODS } from '@/lib/clinic/day';
import { paidTotals } from '@/lib/clinic/balances';

export const dynamic = 'force-dynamic';

const round2 = (n: number) => Math.round(n * 100) / 100;
const validMoney = (n: number) => Number.isFinite(n) && n > 0 && n <= 1_000_000;

/**
 * POST /api/admin/day/collect
 * { queue_entry_id? | booking_id? | invoice_id?, amount_egp, due_egp?, payment_method }
 *
 * Take money for one visit. The first payment issues the visit's invoice for
 * `due_egp` (what the patient owes; defaults to the amount paid); every
 * payment is its own row, so the patient may pay part now and the rest later.
 * The invoice turns 'paid' when its payments reach what is due. `invoice_id`
 * pays towards an older invoice (a balance from a previous visit).
 *
 * Patient, doctor and visit type come from the row on the server, not from
 * the browser.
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
  const invoiceId = typeof body.invoice_id === 'string' ? body.invoice_id : null;
  const queueEntryId = typeof body.queue_entry_id === 'string' ? body.queue_entry_id : null;
  let bookingId = typeof body.booking_id === 'string' ? body.booking_id : null;
  const amount = round2(Number(body.amount_egp));
  const dueInput = body.due_egp == null || body.due_egp === '' ? null : round2(Number(body.due_egp));
  const method = typeof body.payment_method === 'string' ? body.payment_method : 'cash';

  if (!invoiceId && !queueEntryId && !bookingId) {
    return NextResponse.json({ error: 'invoice_id, queue_entry_id or booking_id is required' }, { status: 400 });
  }
  if (!validMoney(amount)) return NextResponse.json({ error: 'اكتب مبلغ صحيح.' }, { status: 400 });
  if (dueInput != null && !validMoney(dueInput)) {
    return NextResponse.json({ error: 'اكتب المبلغ المطلوب صح.' }, { status: 400 });
  }
  if (!PAYMENT_METHODS.some((m) => m.code === method)) {
    return NextResponse.json({ error: 'طريقة الدفع غير معروفة.' }, { status: 400 });
  }

  const supabase = createAdminClient();
  const INVOICE_COLUMNS = 'id, invoice_number, status, patient_pays_egp';
  type Invoice = { id: string; invoice_number: string | null; status: string; patient_pays_egp: number | string };

  let invoice: Invoice | null = null;

  if (invoiceId) {
    const { data } = await supabase
      .from('clinic_invoices')
      .select(INVOICE_COLUMNS)
      .eq('id', invoiceId)
      .eq('tenant_id', tenantId)
      .maybeSingle();
    if (!data) return NextResponse.json({ error: 'الفاتورة غير موجودة.' }, { status: 404 });
    invoice = data as Invoice;
  } else {
    // Resolve the visit, then look for the invoice it already has.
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
    } else {
      const { data: booking } = await supabase
        .from('bookings')
        .select('id, doctor_id, patient_id, status, patients:patient_id(name_ar)')
        .eq('id', bookingId as string)
        .eq('tenant_id', tenantId)
        .maybeSingle();
      if (!booking) return NextResponse.json({ error: 'الحجز غير موجود.' }, { status: 404 });
      if (booking.status === 'cancelled') return NextResponse.json({ error: 'الحجز ملغي.' }, { status: 409 });
      const p = (Array.isArray(booking.patients) ? booking.patients[0] : booking.patients) as
        | { name_ar?: string | null }
        | null
        | undefined;
      doctorId = booking.doctor_id as string;
      patientId = (booking.patient_id as string | null) ?? null;
      patientName = p?.name_ar || patientName;
    }

    // The visit's invoice may hang off the queue entry or off its booking
    // (paid ahead, before the patient arrived).
    const filters = [queueEntryId ? `queue_entry_id.eq.${queueEntryId}` : null, bookingId ? `booking_id.eq.${bookingId}` : null]
      .filter(Boolean)
      .join(',');
    const { data: existing } = await supabase
      .from('clinic_invoices')
      .select(INVOICE_COLUMNS)
      .eq('tenant_id', tenantId)
      .neq('status', 'cancelled')
      .or(filters)
      .order('created_at', { ascending: true });
    const candidates = (existing ?? []) as Invoice[];
    invoice = candidates.find((i) => i.status === 'paid') ?? candidates[0] ?? null;

    if (!invoice) {
      const due = dueInput ?? amount;
      if (amount > due) {
        return NextResponse.json({ error: 'المدفوع أكبر من المطلوب.' }, { status: 400 });
      }

      let description = 'كشف';
      if (visitTypeId) {
        const { data: type } = await supabase.from('doctor_visit_types').select('name').eq('id', visitTypeId).maybeSingle();
        if (type?.name) description = type.name as string;
      }

      const { data: invoiceNumber, error: rpcError } = await supabase.rpc('next_invoice_number', {
        p_tenant_id: tenantId,
      });
      if (rpcError) {
        return NextResponse.json({ error: `Failed to generate invoice number: ${rpcError.message}` }, { status: 500 });
      }

      // Issued, not paid: the payment row below is what makes it paid.
      const { data: created, error: insertError } = await supabase
        .from('clinic_invoices')
        .insert({
          tenant_id: tenantId,
          patient_name_ar: patientName,
          patient_id: patientId,
          doctor_id: doctorId,
          invoice_number: invoiceNumber,
          line_items: [{ description, qty: 1, unit_price_egp: due }],
          subtotal_egp: due,
          discount_egp: 0,
          insurance_covered: 0,
          patient_pays_egp: due,
          status: 'issued',
          queue_entry_id: queueEntryId,
          booking_id: bookingId,
          visit_type_id: visitTypeId,
          created_by: admin.id,
          invoice_date: clinicToday(),
        })
        .select(INVOICE_COLUMNS)
        .single();
      if (insertError || !created) {
        return NextResponse.json({ error: insertError?.message ?? 'تعذّر إنشاء الفاتورة.' }, { status: 500 });
      }
      invoice = created as Invoice;
    }
  }

  if (invoice.status === 'cancelled') {
    return NextResponse.json({ error: 'الفاتورة ملغية.' }, { status: 409 });
  }

  const due = Number(invoice.patient_pays_egp);
  const paidBefore = (await paidTotals(supabase, [invoice.id])).get(invoice.id) ?? 0;
  const remainingBefore = round2(due - paidBefore);
  if (invoice.status === 'paid' || remainingBefore <= 0) {
    return NextResponse.json({ error: 'الزيارة دي اتحصّلت بالكامل قبل كده.', code: 'paid' }, { status: 409 });
  }
  if (amount > remainingBefore) {
    return NextResponse.json(
      { error: `المبلغ أكبر من الباقي (${remainingBefore} ج.م).`, code: 'over', remaining_egp: remainingBefore },
      { status: 400 },
    );
  }

  const now = new Date().toISOString();
  const { data: payment, error: payError } = await supabase
    .from('clinic_invoice_payments')
    .insert({
      tenant_id: tenantId,
      invoice_id: invoice.id,
      amount_egp: amount,
      payment_method: method,
      payment_date: clinicToday(),
      paid_at: now,
      collected_by: admin.id,
      collected_by_name: admin.name ?? null,
    })
    .select('id')
    .single();
  if (payError || !payment) {
    return NextResponse.json({ error: payError?.message ?? 'تعذّر تسجيل الدفعة.' }, { status: 500 });
  }

  // Two desks (or a double click) may have paid at once: never keep more than is due.
  const paidAfter = (await paidTotals(supabase, [invoice.id])).get(invoice.id) ?? 0;
  if (paidAfter > due) {
    await supabase.from('clinic_invoice_payments').delete().eq('id', payment.id);
    return NextResponse.json({ error: 'الزيارة دي اتحصّلت قبل كده.', code: 'paid' }, { status: 409 });
  }

  const fullyPaid = round2(due - paidAfter) <= 0;
  await supabase
    .from('clinic_invoices')
    .update(
      fullyPaid
        ? { status: 'paid', paid_at: now, payment_method: method }
        : { status: 'issued', payment_method: method },
    )
    .eq('id', invoice.id);

  return NextResponse.json({
    invoice: {
      id: invoice.id,
      invoice_number: invoice.invoice_number,
      status: fullyPaid ? 'paid' : 'issued',
      due_egp: due,
      paid_egp: paidAfter,
      remaining_egp: round2(due - paidAfter),
    },
  });
}
