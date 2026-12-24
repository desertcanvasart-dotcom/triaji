import { describe, expect, it } from 'vitest';
import { insurerPricing, parseAgreedPrices, parseDiscountPct } from '@triaji/shared/lib/billing/insurer-pricing';

const terms = { discount_pct: 10, prices: { checkup: 200 } };

describe('what a visit costs for an insurer', () => {
  it('uses the agreed price of the visit type and does not discount it', () => {
    expect(insurerPricing(terms, 'checkup', 300)).toEqual({ visit_price: 200, agreed: true, discount: 0 });
  });

  it('falls back to the discount for a visit type without an agreed price', () => {
    expect(insurerPricing(terms, 'follow-up', 300)).toEqual({ visit_price: 300, agreed: false, discount: 30 });
    expect(insurerPricing(terms, null, 300)).toEqual({ visit_price: 300, agreed: false, discount: 30 });
  });

  it('discounts the other lines even when the visit is at an agreed price', () => {
    expect(insurerPricing(terms, 'checkup', 300, 150)).toEqual({ visit_price: 200, agreed: true, discount: 15 });
    expect(insurerPricing(terms, 'follow-up', 300, 150).discount).toBe(45);
  });

  it('changes nothing without a contract', () => {
    expect(insurerPricing(null, 'checkup', 300, 50)).toEqual({ visit_price: 300, agreed: false, discount: 0 });
    expect(insurerPricing({ discount_pct: null, prices: {} }, 'checkup', 300)).toEqual({ visit_price: 300, agreed: false, discount: 0 });
  });

  it('treats an agreed price of zero as a price, and rounds the discount to piastres', () => {
    expect(insurerPricing({ discount_pct: null, prices: { free: 0 } }, 'free', 300).visit_price).toBe(0);
    expect(insurerPricing({ discount_pct: 12.5, prices: {} }, null, 333.33).discount).toBe(41.67);
  });
});

describe('reading a contract from a form', () => {
  it('reads prices, clears empty ones and refuses bad ones', () => {
    expect(parseAgreedPrices({ a: '200', b: '', c: 99.999, d: null })).toEqual({ a: 200, b: null, c: 100, d: null });
    expect(parseAgreedPrices(undefined)).toEqual({});
    expect(parseAgreedPrices({ a: -1 })).toBeNull();
    expect(parseAgreedPrices({ a: 'abc' })).toBeNull();
    expect(parseAgreedPrices([200])).toBeNull();
  });

  it('reads a discount, empty meaning none', () => {
    expect(parseDiscountPct('')).toBeNull();
    expect(parseDiscountPct('12.5')).toBe(12.5);
    expect(parseDiscountPct(0)).toBeNaN();
    expect(parseDiscountPct(150)).toBeNaN();
  });
});
