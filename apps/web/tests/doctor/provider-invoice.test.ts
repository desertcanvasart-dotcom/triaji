// The checks a lab or pharmacy invoice passes in the form and again in the API.
import { describe, expect, it } from 'vitest';
import { checkInvoice } from '@triaji/shared/lib/billing/provider-invoice';

const line = { description: ' صورة دم ', qty: 2, unit_price_egp: '100.50' };
const problem = (input: Parameters<typeof checkInvoice>[0]) => {
  const r = checkInvoice(input);
  return r.ok ? null : r.problem;
};

describe('provider invoice', () => {
  it('cleans lines and adds them up', () => {
    const r = checkInvoice({ lines: [line], discount: '1', insurance: 100 });
    expect(r).toMatchObject({
      ok: true,
      lines: [{ description: 'صورة دم', qty: 2, unit_price_egp: 100.5 }],
      totals: { subtotal: 201, patientPays: 100 },
    });
  });
  it('keeps piastres exact', () => {
    const r = checkInvoice({ lines: [{ ...line, qty: 3, unit_price_egp: 0.1 }, { ...line, qty: 1, unit_price_egp: 0.2 }] });
    expect(r.ok && r.totals.subtotal).toBe(0.5);
  });
  it('refuses what cannot be an invoice', () => {
    expect(problem({ lines: [] })).toBe('lines');
    expect(problem({ lines: 'x' })).toBe('lines');
    expect(problem({ lines: [{ ...line, description: ' ' }] })).toBe('line');
    expect(problem({ lines: [{ ...line, qty: 1.5 }] })).toBe('line');
    expect(problem({ lines: [{ ...line, unit_price_egp: '' }] })).toBe('line');
    expect(problem({ lines: [{ ...line, unit_price_egp: -1 }] })).toBe('line');
    expect(problem({ lines: [{ ...line, unit_price_egp: 0 }] })).toBe('zero');
    expect(problem({ lines: [line], discount: -1 })).toBe('discount');
    expect(problem({ lines: [line], insurance: 'x' })).toBe('insurance');
    expect(problem({ lines: [line], discount: 101, insurance: 101 })).toBe('over');
  });
  it('allows a free line beside a priced one, and a fully covered invoice', () => {
    expect(problem({ lines: [line, { ...line, unit_price_egp: 0 }] })).toBe(null);
    const r = checkInvoice({ lines: [line], insurance: 201 });
    expect(r.ok && r.totals.patientPays).toBe(0);
  });
});
