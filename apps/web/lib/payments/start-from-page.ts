/** What the pay page does when the patient picks a way to pay (browser side). */

import type { PaymentProvider } from '@triaji/payment-adapters';
import type { Lang } from '@triaji/shared/i18n/strings';

export type StartOutcome =
  /** `reference` is the new payment's: the page must follow it, not the one it opened with. */
  | { kind: 'started'; reference: string; paymentUrl: string | null; fawryCode: string | null }
  | { kind: 'already_paid'; successPath: string | null }
  | { kind: 'cancelled' }
  | { kind: 'error' };

export function successPath(lang: Lang, reference: string, amountEgp: number, provider: string): string {
  return `/${lang}/pay/success?reference=${reference}&amount=${amountEgp}&method=${provider}`;
}

export async function startFromPage(
  reference: string,
  provider: PaymentProvider,
  lang: Lang,
): Promise<StartOutcome> {
  try {
    const res = await fetch('/api/payments/initiate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reference, provider, lang }),
    });
    const data = await res.json();

    if (res.ok && data.reference) {
      return {
        kind: 'started',
        reference: data.reference,
        paymentUrl: data.paymentUrl ?? null,
        fawryCode: data.fawryCode ?? null,
      };
    }
    if (data.code === 'already_paid') {
      const paid = data.paid;
      return {
        kind: 'already_paid',
        successPath: paid ? successPath(lang, paid.reference, paid.amountEgp, paid.provider) : null,
      };
    }
    return { kind: data.code === 'cancelled' ? 'cancelled' : 'error' };
  } catch {
    return { kind: 'error' };
  }
}
