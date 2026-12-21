import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Marking an invoice paid makes the database add the payment row itself
 * (trigger trg_clinic_invoice_fill_payment, migration 082), without a name.
 * Write who took the money — the doctor or the assistant who pressed "paid" —
 * on that row, for the collections report. Never fails the request.
 */
export async function stampCollector(supabase: SupabaseClient, invoiceId: string, name: string | null | undefined): Promise<void> {
  const who = (name ?? '').trim().slice(0, 120);
  if (!who) return;
  const { error } = await supabase
    .from('clinic_invoice_payments')
    .update({ collected_by_name: who })
    .eq('invoice_id', invoiceId)
    .is('collected_by_name', null);
  if (error) console.error('[doctor/payments] collector name not saved:', error.message);
}
