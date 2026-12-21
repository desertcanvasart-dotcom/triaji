import type { createAdminClient } from '@/lib/supabase/server';
import { clinicToday } from '@/lib/clinic/today';
import { paidTotals } from '@/lib/clinic/balances';

type Supabase = ReturnType<typeof createAdminClient>;

export const round2 = (n: number) => Math.round(n * 100) / 100;
export const validMoney = (n: number) => Number.isFinite(n) && n > 0 && n <= 1_000_000;

export interface PayableInvoice {
  id: string;
  invoice_number: string | null;
  status: string;
  patient_pays_egp: number | string;
}

export type PaymentResult =
  | { ok: true; invoice: { id: string; invoice_number: string | null; status: string; due_egp: number; paid_egp: number; remaining_egp: number } }
  | { ok: false; status: number; body: Record<string, unknown> };

/**
 * Record one payment on an invoice. The invoice turns 'paid' when its payments
 * reach what is due; until then it stays 'issued'. Never takes more than is left.
 */
export async function recordPayment(
  supabase: Supabase,
  args: {
    tenantId: string;
    invoice: PayableInvoice;
    amount: number;
    method: string;
    admin: { id: string; name?: string | null };
  },
): Promise<PaymentResult> {
  const { tenantId, invoice, amount, method, admin } = args;

  if (invoice.status === 'cancelled') {
    return { ok: false, status: 409, body: { error: 'الفاتورة ملغية.' } };
  }

  const due = Number(invoice.patient_pays_egp);
  const paidBefore = (await paidTotals(supabase, [invoice.id])).get(invoice.id) ?? 0;
  const remainingBefore = round2(due - paidBefore);
  if (invoice.status === 'paid' || remainingBefore <= 0) {
    return { ok: false, status: 409, body: { error: 'اتحصّلت بالكامل قبل كده.', code: 'paid' } };
  }
  if (amount > remainingBefore) {
    return {
      ok: false,
      status: 400,
      body: { error: `المبلغ أكبر من الباقي (${remainingBefore} ج.م).`, code: 'over', remaining_egp: remainingBefore },
    };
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
    return { ok: false, status: 500, body: { error: payError?.message ?? 'تعذّر تسجيل الدفعة.' } };
  }

  // Two desks (or a double click) may have paid at once: never keep more than is due.
  const paidAfter = (await paidTotals(supabase, [invoice.id])).get(invoice.id) ?? 0;
  if (paidAfter > due) {
    await supabase.from('clinic_invoice_payments').delete().eq('id', payment.id);
    return { ok: false, status: 409, body: { error: 'اتحصّلت قبل كده.', code: 'paid' } };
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

  return {
    ok: true,
    invoice: {
      id: invoice.id,
      invoice_number: invoice.invoice_number,
      status: fullyPaid ? 'paid' : 'issued',
      due_egp: due,
      paid_egp: paidAfter,
      remaining_egp: round2(due - paidAfter),
    },
  };
}

/**
 * How large a discount this user may give on `price`: the owner any amount,
 * other staff up to the clinic's limit (tenant_config.staff_discount_max_pct).
 */
export async function maxDiscountFor(
  supabase: Supabase,
  tenantId: string,
  role: string,
  price: number,
): Promise<number> {
  if (role === 'clinic_owner' || role === 'platform_admin') return price;
  const { data } = await supabase
    .from('tenant_config')
    .select('staff_discount_max_pct')
    .eq('tenant_id', tenantId)
    .maybeSingle();
  const pct = Number(data?.staff_discount_max_pct ?? 0);
  return round2((price * pct) / 100);
}
