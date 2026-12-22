/**
 * POST /api/payments/initiate
 * Pay from the pay page: start a new payment for whatever an earlier one was for.
 *
 * NO AUTH REQUIRED — reference-as-token pattern (accessible from WhatsApp links).
 * So the body only names the earlier payment; what is paid for and the amount are
 * read from it on the server (see restartPayment).
 *
 * Body: { reference, provider, lang? }
 * Returns: { reference, paymentUrl?, fawryCode?, expiresAt } — `reference` is the NEW
 * payment's: that is the one the provider confirms, so follow it from here on.
 * 409: { error, code: 'already_paid' | 'cancelled', paid? }
 */

import { NextRequest, NextResponse } from 'next/server';
import type { PaymentProvider } from '@triaji/payment-adapters';
import { OFFERED_PAYMENT_PROVIDERS } from '@triaji/shared/constants/payment';
import { restartPayment } from '@/lib/payments/initiate';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  let body: { reference?: unknown; provider?: unknown; lang?: unknown } | null;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  if (typeof body?.reference !== 'string' || !body.reference || !body.provider) {
    return NextResponse.json({ error: 'reference and provider are required' }, { status: 400 });
  }

  if (!OFFERED_PAYMENT_PROVIDERS.includes(body.provider as PaymentProvider)) {
    return NextResponse.json(
      { error: `Invalid provider. Must be one of: ${OFFERED_PAYMENT_PROVIDERS.join(', ')}` },
      { status: 400 },
    );
  }

  const result = await restartPayment({
    reference: body.reference,
    provider: body.provider as PaymentProvider,
    lang: body.lang === 'en' ? 'en' : 'ar',
  });

  if (!result.ok) {
    return NextResponse.json(
      { error: result.error, code: result.code, paid: result.paid },
      { status: result.status },
    );
  }

  return NextResponse.json({
    reference: result.reference,
    paymentUrl: result.paymentUrl,
    fawryCode: result.fawryCode,
    expiresAt: result.expiresAt,
  });
}
