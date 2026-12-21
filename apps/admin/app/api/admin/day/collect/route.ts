import { NextRequest, NextResponse } from 'next/server';
import { authenticateAdmin, requireClinicAccess } from '@/lib/auth/api-auth';
import { createAdminClient } from '@/lib/supabase/server';
import { clinicToday } from '@/lib/clinic/today';
import { COLLECT_ROLES, PAYMENT_METHODS } from '@/lib/clinic/day';
import { maxDiscountFor, recordPayment, round2, validMoney } from '@/lib/clinic/payments';

export const dynamic = 'force-dynamic';

/**
 * POST /api/admin/day/collect
 * { queue_entry_id? | booking_id? | invoice_id?, amount_egp, due_egp?, payment_method,
 *   discount_egp?, discount_reason? }
 *
 * Take money for one visit. The first payment issues the visit's invoice for
 * `due_egp` (what the patient owes; defaults to the amount paid); every
 * payment is its own row, so the patient may pay part now and the rest later.
 * The invoice turns 'paid' when its payments reach what is due. `invoice_id`
 * pays towards an older invoice (a balance from a previous visit).
 *
 * A discount may be given when the invoice is first issued: `due_egp` is then
 * the price before the discount, a reason is required, and staff other than
 * the owner are held to the clinic's limit.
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
  const discount = body.discount_egp == null || body.discount_egp === '' ? 0 : round2(Number(body.discount_egp));
  const discountReason = typeof body.discount_reason === 'string' ? body.discount_reason.trim().slice(0, 200) : '';

  if (!invoiceId && !queueEntryId && !bookingId) {
    return NextResponse.json({ error: 'invoice_id, queue_entry_id or booking_id is required' }, { status: 400 });
  }
  if (!validMoney(amount)) return NextResponse.json({ error: 'اكتب مبلغ صحيح.' }, { status: 400 });
  if (dueInput != null && !validMoney(dueInput)) {
    return NextResponse.json({ error: 'اكتب المبلغ المطلوب صح.' }, { status: 400 });
  }
  if (!Number.isFinite(discount) || discount < 0) {
    return NextResponse.json({ error: 'اكتب الخصم صح.' }, { status: 400 });
  }
  if (discount > 0 && !discountReason) {
    return NextResponse.json({ error: 'اكتب سبب الخصم.', code: 'discount_reason' }, { status: 400 });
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
      // `price` is before the discount; `due` is what the patient owes after it.
      const price = dueInput ?? round2(amount + discount);
      if (discount > 0) {
        if (discount >= price) {
          return NextResponse.json({ error: 'الخصم لازم يكون أقل من السعر.' }, { status: 400 });
        }
        const allowed = await maxDiscountFor(supabase, tenantId, admin.role, price);
        if (discount > allowed) {
          return NextResponse.json(
            { error: `أقصى خصم مسموح لك ${allowed} ج.م.`, code: 'discount_limit', max_discount_egp: allowed },
            { status: 403 },
          );
        }
      }
      const due = round2(price - discount);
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
          line_items: [{ description, qty: 1, unit_price_egp: price }],
          subtotal_egp: price,
          discount_egp: discount,
          discount_reason: discount > 0 ? discountReason : null,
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

  const result = await recordPayment(supabase, { tenantId, invoice, amount, method, admin });
  if (!result.ok) return NextResponse.json(result.body, { status: result.status });
  return NextResponse.json({ invoice: result.invoice });
}
