// The insurance-claim rules the doctor portal and the clinic panel share.
import { describe, expect, it } from 'vitest';
import { claimStatus, daysBetween, patientSide, shareLimits, suggestedShare } from '@triaji/shared/lib/billing/insurance-claim';

const invoice = { subtotal: 1000, discount: 100, patientPaid: 0, insurerSettled: 0 };

describe('insurance share of an invoice', () => {
  it('can be anything the patient has not paid yet', () => {
    expect(shareLimits(invoice)).toEqual({ min: 0, max: 900 });
    expect(shareLimits({ ...invoice, patientPaid: 150 })).toEqual({ min: 0, max: 750 });
    expect(shareLimits({ ...invoice, patientPaid: 900 }).max).toBe(0);
  });
  it('never drops below what the insurer paid or rejected', () => {
    expect(shareLimits({ ...invoice, insurerSettled: 300 }).min).toBe(300);
  });
  it('is suggested from the coverage after discount, within the limits', () => {
    expect(suggestedShare(invoice, 80)).toBe(720);
    expect(suggestedShare(invoice, null)).toBe(900);
    expect(suggestedShare({ ...invoice, patientPaid: 400 }, 80)).toBe(500);
    expect(suggestedShare({ ...invoice, insurerSettled: 800 }, 50)).toBe(800);
    expect(suggestedShare({ ...invoice, subtotal: 99.99, discount: 0 }, 33)).toBe(33);
  });
  it('leaves the rest on the patient', () => {
    expect(patientSide(invoice, 720)).toEqual({ patientPays: 180, settled: false });
    expect(patientSide(invoice, 900)).toEqual({ patientPays: 0, settled: true });
    expect(patientSide({ ...invoice, patientPaid: 150 }, 750)).toEqual({ patientPays: 150, settled: true });
  });
});

describe('claim status', () => {
  const claim = { insurer_id: 'i', submitted_on: null, paid: 0, rejected: 0, outstanding: 100 };
  it('follows the claim from invoice to payment', () => {
    expect(claimStatus({ ...claim, insurer_id: null })).toBe('unassigned');
    expect(claimStatus(claim)).toBe('pending');
    expect(claimStatus({ ...claim, submitted_on: '2026-12-01' })).toBe('submitted');
    expect(claimStatus({ ...claim, paid: 40, outstanding: 60 })).toBe('partial');
    expect(claimStatus({ ...claim, paid: 100, outstanding: 0 })).toBe('paid');
    expect(claimStatus({ ...claim, rejected: 100, outstanding: 0 })).toBe('rejected');
  });
  it('counts days across a month end', () => expect(daysBetween('2026-11-28', '2026-12-02')).toBe(4));
});
