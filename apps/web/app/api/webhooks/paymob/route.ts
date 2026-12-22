/**
 * POST /api/webhooks/paymob
 * Receives Paymob payment webhook callbacks.
 * Verifies HMAC-SHA512 signature, then delegates to shared processor.
 *
 * Body: { type: 'TRANSACTION', obj: { …transaction } }, with ?hmac= in the address.
 * https://developers.paymob.com/paymob-docs/developers/webhook-callbacks-and-hmac/hmac/hmac-transaction-callback
 */

import { NextRequest, NextResponse } from 'next/server';
import { PaymobAdapter } from '@triaji/payment-adapters';
import { processPaymentCompletion } from '@/lib/payments/process-webhook';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  let payload: Record<string, unknown>;

  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  // Paymob sends HMAC in query parameter or header
  const hmac =
    request.nextUrl.searchParams.get('hmac') ??
    request.headers.get('x-hmac') ??
    '';

  if (!hmac) {
    console.error('[webhook/paymob] Missing HMAC');
    return NextResponse.json({ error: 'Missing HMAC' }, { status: 401 });
  }

  // The signature covers fields of the transaction, which Paymob puts in `obj`.
  const txn = payload?.obj as Record<string, unknown> | undefined;
  if (!txn || !PaymobAdapter.verifyWebhookSignature(txn, hmac)) {
    console.error('[webhook/paymob] Invalid HMAC signature');
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 });
  }

  // Refunds, voids and holds are "successful" transactions too, but not payments.
  // All of these fields are signed.
  const isPayment =
    txn.success === true &&
    !txn.pending &&
    !txn.is_auth &&
    !txn.is_voided &&
    !txn.is_refunded &&
    (!txn.has_parent_transaction || txn.is_capture === true);
  if (!isPayment) {
    console.log('[webhook/paymob] Not a completed payment:', txn.id);
    return NextResponse.json({ received: true });
  }

  // Extract our reference from order merchant_order_id
  const order = txn.order as Record<string, unknown> | undefined;
  const triajiReference = (order?.merchant_order_id as string) ?? '';

  if (!triajiReference) {
    console.error('[webhook/paymob] Missing merchant_order_id');
    return NextResponse.json({ error: 'Missing reference' }, { status: 400 });
  }

  // Determine payment method from source_data
  const sourceData = txn.source_data as Record<string, string> | undefined;
  const paymentMethod = sourceData
    ? `card_${sourceData.sub_type ?? sourceData.type ?? 'unknown'}`
    : 'card';

  const result = await processPaymentCompletion(triajiReference, {
    providerOrderId: String(txn.id ?? ''),
    paymentMethod,
    // Not `created_at`: Paymob sends it without a time zone.
    paidAt: new Date(),
    webhookPayload: payload,
    // merchant_order_id is NOT signed, and the payer's own browser is given a valid
    // signature. So the signed order and amount must be the ones of this payment.
    mustMatch: {
      providerOrderId: String(order?.id ?? ''),
      amountEgp: txn.currency === 'EGP' ? Number(txn.amount_cents) / 100 : 0,
    },
  });

  if (!result.success) {
    console.error('[webhook/paymob] Processing failed:', result.error);
    return NextResponse.json({ received: true, error: result.error });
  }

  return NextResponse.json({ received: true, success: true });
}
