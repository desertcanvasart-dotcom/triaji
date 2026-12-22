/**
 * POST /api/webhooks/fawry
 * Receives Fawry payment webhook callbacks.
 * Verifies the signature, then delegates to shared processor.
 * https://developer.fawrystaging.com/docs/payment-notifications/server-notification-v2
 */

import { NextRequest, NextResponse } from 'next/server';
import { FawryAdapter } from '@triaji/payment-adapters';
import { processPaymentCompletion } from '@/lib/payments/process-webhook';

export const dynamic = 'force-dynamic';

/** Fawry sends amounts as JSON numbers but signs them with two decimals (350 → "350.00"). */
function signedAmount(value: unknown): string {
  return value == null || value === '' ? '' : Number(value).toFixed(2);
}

// Fawry sends webhooks as POST with JSON body
export async function POST(request: NextRequest) {
  let payload: Record<string, string>;

  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  // V2 notifications name these fawryRefNumber / merchantRefNumber; also accept the
  // names used by Fawry's other calls.
  const fawryReference = String(payload.fawryRefNumber ?? payload.referenceNumber ?? '');
  const triajiReference = String(payload.merchantRefNumber ?? payload.merchantRefNum ?? '');

  // Verify Fawry V2 signature (plain SHA-256)
  const receivedHash = payload.messageSignature;
  if (!receivedHash) {
    console.error('[webhook/fawry] Missing messageSignature');
    return NextResponse.json({ error: 'Missing signature' }, { status: 401 });
  }

  const isValid = FawryAdapter.verifyWebhookSignature(
    {
      referenceNumber: fawryReference,
      merchantRefNum: triajiReference,
      paymentAmount: signedAmount(payload.paymentAmount),
      orderAmount: signedAmount(payload.orderAmount),
      orderStatus: payload.orderStatus ?? '',
      paymentMethod: payload.paymentMethod ?? '',
      // Fawry ships this field misspelled as `paymentRefrenceNumber`; accept
      // either spelling. Empty for notifications that carry no payment ref.
      paymentReferenceNumber:
        payload.paymentRefrenceNumber ?? payload.paymentReferenceNumber ?? '',
    },
    receivedHash,
  );

  if (!isValid) {
    console.error('[webhook/fawry] Invalid signature');
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 });
  }

  // Only process successful payments
  const status = payload.orderStatus?.toUpperCase();
  if (status !== 'PAID' && status !== 'NEW') {
    // Log non-success statuses but acknowledge receipt
    console.log('[webhook/fawry] Non-payment status:', status, 'ref:', triajiReference);
    return NextResponse.json({ received: true });
  }

  if (status !== 'PAID') {
    return NextResponse.json({ received: true });
  }

  if (!triajiReference) {
    console.error('[webhook/fawry] Missing merchantRefNumber');
    return NextResponse.json({ error: 'Missing reference' }, { status: 400 });
  }

  const result = await processPaymentCompletion(triajiReference, {
    providerOrderId: fawryReference,
    paymentMethod: `fawry_${payload.paymentMethod ?? 'unknown'}`,
    paidAt: new Date(),
    webhookPayload: payload,
  });

  if (!result.success) {
    console.error('[webhook/fawry] Processing failed:', result.error);
    // Still return 200 to avoid Fawry retries for known errors
    return NextResponse.json({ received: true, error: result.error });
  }

  return NextResponse.json({ received: true, success: true });
}
