/**
 * Rules for an insurance claim held on a clinic invoice (migration 088), shared
 * by the doctor portal and the clinic panel so both show the same status and
 * the same limits. Pure.
 */

export const MAX_INSURERS = 100;

/** When an insurer has no payment terms, claims older than this count as overdue. */
export const DEFAULT_TERMS_DAYS = 60;

/**
 * unassigned — no insurer picked yet; pending — not sent to the insurer;
 * submitted — sent, nothing paid; partial — part paid; paid — nothing left,
 * something paid; rejected — nothing left, nothing paid, all rejected.
 */
export type InvoiceClaimStatus = 'unassigned' | 'pending' | 'submitted' | 'partial' | 'paid' | 'rejected';

export function claimStatus(c: {
  insurer_id: string | null;
  submitted_on: string | null;
  paid: number;
  rejected: number;
  outstanding: number;
}): InvoiceClaimStatus {
  if (c.outstanding <= 0.004) return c.paid > 0 ? 'paid' : 'rejected';
  if (!c.insurer_id) return 'unassigned';
  if (c.paid > 0) return 'partial';
  return c.submitted_on ? 'submitted' : 'pending';
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export interface ShareInput {
  subtotal: number;
  discount: number;
  /** What the patient already paid on the invoice. */
  patientPaid: number;
  /** What the insurer already paid or rejected on it. */
  insurerSettled: number;
}

/** The least and most an invoice's insurance share can be set to. */
export function shareLimits(i: ShareInput): { min: number; max: number } {
  return {
    min: round2(Math.max(0, i.insurerSettled)),
    // The patient's money is not handed back here, so the insurer can only
    // take over what is still unpaid.
    max: round2(Math.max(0, i.subtotal - i.discount - i.patientPaid)),
  };
}

/** The share an insurer's coverage % gives on this invoice, within the limits. */
export function suggestedShare(i: ShareInput, coveragePct: number | null): number {
  const { min, max } = shareLimits(i);
  const net = Math.max(0, i.subtotal - i.discount);
  const share = coveragePct ? round2((net * coveragePct) / 100) : max;
  return Math.min(max, Math.max(min, share));
}

/** What the patient owes after the insurer takes `share`, and if that settles it. */
export function patientSide(i: ShareInput, share: number): { patientPays: number; settled: boolean } {
  const patientPays = round2(Math.max(0, i.subtotal - i.discount - share));
  return { patientPays, settled: round2(patientPays - i.patientPaid) <= 0 };
}
