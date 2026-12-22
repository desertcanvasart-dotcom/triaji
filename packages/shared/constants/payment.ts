import type { PaymentProvider } from '../types/payment';

/**
 * The payment methods patients can use and facilities can switch on.
 *
 * Vodafone Cash is left out on purpose: its confirmations are not known to work, so
 * a patient could pay and still show as unpaid. To bring it back, first make
 * apps/web/app/api/webhooks/vodafone match Vodafone's merchant document, then add
 * 'vodafone_cash' here and to the help pages (apps/web/content/docs).
 */
export const OFFERED_PAYMENT_PROVIDERS: readonly PaymentProvider[] = ['fawry', 'paymob'];
