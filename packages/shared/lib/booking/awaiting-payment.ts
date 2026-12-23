import type { SupabaseClient } from '@supabase/supabase-js';

/** Ids per request, so a long list does not make the address too long. */
const CHUNK = 100;

/**
 * Which of these bookings are waiting for the patient to pay online.
 *
 * There is no booking status for it: such a booking is `pending`, with a payment
 * that is still open. The expiry job and late payment confirmations look for
 * `pending`, so keep it that way. Once staff confirm the booking it no longer waits.
 *
 * Only marks a list, so a failed read is logged and marks nothing.
 */
export async function bookingsAwaitingPayment(
  supabase: SupabaseClient,
  bookings: readonly { id: unknown; status: unknown }[],
): Promise<Set<string>> {
  const pending = bookings.filter((b) => b.status === 'pending').map((b) => b.id as string);
  const open = new Set<string>();
  const paid = new Set<string>();

  for (let i = 0; i < pending.length; i += CHUNK) {
    const { data, error } = await supabase
      .from('payment_transactions')
      .select('payable_id, status')
      .eq('payable_type', 'booking')
      .in('status', ['pending', 'processing', 'completed'])
      .in('payable_id', pending.slice(i, i + CHUNK));
    if (error) {
      console.error('[bookings] could not read which ones await payment:', error.message);
      return new Set();
    }
    // Every method the patient tries is its own payment; one that went through is enough.
    for (const p of data ?? []) (p.status === 'completed' ? paid : open).add(p.payable_id as string);
  }

  for (const id of paid) open.delete(id);
  return open;
}
