/**
 * What a visit costs for an insurer's patient (migration 109): the price agreed
 * for the visit type when there is one, otherwise the doctor's own price less
 * the insurer's discount. Other lines on the invoice take the discount too.
 */

export interface InsurerTerms {
  /** Discount off the doctor's prices, 0–100; null when the contract has none. */
  discount_pct: number | null;
  /** Agreed price per visit type id. */
  prices: Record<string, number>;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export interface InsurerPricing {
  /** Price of the visit line. */
  visit_price: number;
  /** True when visit_price is the agreed one. */
  agreed: boolean;
  /** Discount in money on everything that is not at an agreed price. */
  discount: number;
}

/**
 * @param visitTypeId the visit's type, if it has one
 * @param listPrice   the doctor's own price for the visit
 * @param otherLines  total of the invoice's other lines
 */
export function insurerPricing(
  terms: InsurerTerms | null | undefined,
  visitTypeId: string | null | undefined,
  listPrice: number,
  otherLines = 0,
): InsurerPricing {
  const agreedPrice = terms && visitTypeId ? terms.prices[visitTypeId] : undefined;
  const agreed = typeof agreedPrice === 'number' && Number.isFinite(agreedPrice) && agreedPrice >= 0;
  const visit_price = agreed ? agreedPrice : listPrice;
  const pct = terms?.discount_pct ?? 0;
  const discounted = (agreed ? 0 : visit_price) + Math.max(0, otherLines);
  return { visit_price, agreed, discount: pct > 0 ? round2((discounted * Math.min(pct, 100)) / 100) : 0 };
}

/** Reads { visit_type_id: price | '' } from a form; '' or null clears a price. Null when a price is invalid. */
export function parseAgreedPrices(v: unknown): Record<string, number | null> | null {
  if (v == null) return {};
  if (typeof v !== 'object' || Array.isArray(v)) return null;
  const out: Record<string, number | null> = {};
  for (const [id, raw] of Object.entries(v as Record<string, unknown>)) {
    if (raw === '' || raw == null) {
      out[id] = null;
      continue;
    }
    const n = typeof raw === 'number' ? raw : parseFloat(String(raw));
    if (!Number.isFinite(n) || n < 0 || n > 10_000_000) return null;
    out[id] = round2(n);
  }
  return out;
}

/** A discount percentage from a form: null when empty, NaN when invalid. */
export function parseDiscountPct(v: unknown): number | null {
  if (v === '' || v == null) return null;
  const n = typeof v === 'number' ? v : parseFloat(String(v));
  return Number.isFinite(n) && n > 0 && n <= 100 ? round2(n) : NaN;
}
