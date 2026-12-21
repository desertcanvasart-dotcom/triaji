import type { createAdminClient } from '@/lib/supabase/server';
import { normalizePatientPhone } from '@triaji/shared/constants/phone';

type Supabase = ReturnType<typeof createAdminClient>;

/** An invoice with money still owed on it. */
export interface OpenInvoice {
  id: string;
  invoice_number: string | null;
  invoice_date: string;
  doctor_id: string;
  patient_name: string;
  /** The patient's phone: what identifies them across visits (names repeat). */
  phone: string | null;
  queue_entry_id: string | null;
  booking_id: string | null;
  due_egp: number;
  paid_egp: number;
  remaining_egp: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Sum of the payments recorded on each of these invoices. */
export async function paidTotals(supabase: Supabase, invoiceIds: string[]): Promise<Map<string, number>> {
  const totals = new Map<string, number>();
  if (invoiceIds.length === 0) return totals;
  const { data } = await supabase
    .from('clinic_invoice_payments')
    .select('invoice_id, amount_egp')
    .in('invoice_id', invoiceIds);
  for (const p of data ?? []) {
    const id = p.invoice_id as string;
    totals.set(id, round2((totals.get(id) ?? 0) + Number(p.amount_egp)));
  }
  return totals;
}

/**
 * Every issued invoice of this clinic that is not fully paid, with what is
 * left on it. A walk-in often has no patient record, so the phone comes from
 * the patient row when there is one and from the queue entry otherwise.
 */
export async function openInvoices(supabase: Supabase, tenantId: string): Promise<OpenInvoice[]> {
  const { data } = await supabase
    .from('clinic_invoices')
    .select(
      'id, invoice_number, invoice_date, doctor_id, patient_name_ar, patient_pays_egp, queue_entry_id, booking_id, patients:patient_id(phone_number), clinic_queue:queue_entry_id(patient_phone)',
    )
    .eq('tenant_id', tenantId)
    .eq('status', 'issued')
    .order('invoice_date', { ascending: true })
    .limit(1000);

  const rows = data ?? [];
  const ids = rows.map((r) => r.id as string);
  const paid = await paidTotals(supabase, ids);

  // An invoice for a sold package hangs off no visit: its patient's phone is
  // on the package.
  const packagePhone = new Map<string, string>();
  if (ids.length > 0) {
    const { data: sold } = await supabase
      .from('clinic_patient_packages')
      .select('invoice_id, patient_phone')
      .in('invoice_id', ids);
    for (const s of sold ?? []) packagePhone.set(s.invoice_id as string, s.patient_phone as string);
  }

  const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));

  const out: OpenInvoice[] = [];
  for (const r of rows) {
    const due = Number(r.patient_pays_egp ?? 0);
    const paidSoFar = paid.get(r.id as string) ?? 0;
    const remaining = round2(due - paidSoFar);
    if (remaining <= 0) continue;
    const patient = one(r.patients as { phone_number?: string | null } | { phone_number?: string | null }[] | null);
    const queue = one(r.clinic_queue as { patient_phone?: string | null } | { patient_phone?: string | null }[] | null);
    const rawPhone = patient?.phone_number ?? queue?.patient_phone ?? packagePhone.get(r.id as string) ?? null;
    out.push({
      id: r.id as string,
      invoice_number: (r.invoice_number as string | null) ?? null,
      invoice_date: r.invoice_date as string,
      doctor_id: r.doctor_id as string,
      patient_name: r.patient_name_ar as string,
      phone: rawPhone ? (normalizePatientPhone(rawPhone) ?? rawPhone) : null,
      queue_entry_id: (r.queue_entry_id as string | null) ?? null,
      booking_id: (r.booking_id as string | null) ?? null,
      due_egp: due,
      paid_egp: paidSoFar,
      remaining_egp: remaining,
    });
  }
  return out;
}
