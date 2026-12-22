// Paying from the pay page: the page's own request goes through the real route, webhook
// processor and expiry job. The database and the payment companies are small stand-ins.
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, any>;
const h = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, any>[]>,
  created: [] as Record<string, any>[],
  providerResult: {} as Record<string, any>,
  whatsapp: [] as string[],
}));

vi.mock('@triaji/shared/supabase', () => ({
  createServerClient: () => ({
    rpc: async () => ({ data: `PAY-2026-00000${h.tables.payment_transactions!.length + 1}`, error: null }),
    from: (table: string) => {
      const tests: ((r: Row) => boolean)[] = [];
      let change: Row | null = null;
      const run = () => {
        const rows = h.tables[table]!.filter((r) => tests.every((ok) => ok(r)));
        if (change) rows.forEach((r) => Object.assign(r, change));
        return structuredClone(rows);
      };
      const one = async () => ({ data: run()[0] ?? null, error: null });
      const query: Row = {
        select: () => query,
        limit: () => query,
        update: (c: Row) => ((change = c), query),
        eq: (k: string, v: unknown) => (tests.push((r) => r[k] === v), query),
        neq: (k: string, v: unknown) => (tests.push((r) => r[k] !== v), query),
        in: (k: string, v: unknown[]) => (tests.push((r) => v.includes(r[k])), query),
        lt: (k: string, v: string) => (tests.push((r) => r[k] < v), query),
        single: one,
        maybeSingle: one,
        insert: async (row: Row) => {
          h.tables[table]!.push({ id: `txn-${h.tables[table]!.length + 1}`, created_at: new Date().toISOString(), ...row });
          return { error: null };
        },
        then: (done: (v: unknown) => void) => done({ data: run(), error: null }),
      };
      return query;
    },
  }),
}));
vi.mock('@triaji/payment-adapters', () => ({
  getPaymentAdapter: (provider: string) => ({
    createPayment: async (req: Row) => {
      h.created.push({ provider, ...req });
      return { success: true, providerOrderId: 'order-1', ...h.providerResult };
    },
  }),
}));
vi.mock('@/lib/whatsapp/client', () => ({ sendWhatsAppMessage: async (_: string, m: string) => void h.whatsapp.push(m) }));
vi.mock('@/lib/chain/patient-recognition', () => ({ getChainForTenant: async () => null, upsertChainPatient: async () => {} }));

import { POST as initiate } from '@/app/api/payments/initiate/route';
import { GET as status } from '@/app/api/payments/[reference]/route';
import { POST as expire } from '@/app/api/cron/payment-expiry/route';
import { processPaymentCompletion } from '@/lib/payments/process-webhook';
import { startFromPage } from '@/lib/payments/start-from-page';
import { NextRequest } from 'next/server';

const OLD = 'PAY-2026-000001';
const txns = () => h.tables.payment_transactions!;
const post = (body: unknown) =>
  initiate(new NextRequest('http://localhost/api/payments/initiate', { method: 'POST', body: JSON.stringify(body) }));
const pageSees = async (reference: string) =>
  (await status({} as never, { params: Promise.resolve({ reference }) })).json();
const complete = (reference: string) =>
  processPaymentCompletion(reference, { providerOrderId: 'x', paymentMethod: 'x', paidAt: new Date(), webhookPayload: {} });
const runExpiry = () =>
  expire(new NextRequest('http://localhost/api/cron/payment-expiry', { method: 'POST', headers: { authorization: 'Bearer s' } }));

beforeEach(() => {
  const patients = { name_ar: 'منى', phone_number: '+201000000000' };
  Object.assign(h, { created: [], whatsapp: [], providerResult: {} });
  h.tables = {
    payment_transactions: [{
      id: 'txn-1', triaji_reference: OLD, payable_type: 'booking', payable_id: 'booking-1', patient_id: 'patient-1',
      provider: 'fawry', amount_egp: 250, status: 'pending', created_at: new Date().toISOString(),
    }],
    // The doctor's price went up after the booking was made.
    bookings: [{ id: 'booking-1', slot_id: 'slot-1', status: 'pending', patient_id: 'patient-1', patients, doctors: { name_ar: 'سارة', consultation_fee_egp: 400 } }],
    clinic_invoices: [{ id: 'invoice-1', status: 'issued', patient_pays_egp: 300, patient_id: 'patient-1', invoice_number: 'INV-1', patients }],
    lab_order_routing: [{ id: 'routing-1', patient_id: 'patient-1', chain_order_id: 'L-1', patients }],
    patients: [{ id: 'patient-1', ...patients }],
    doctor_availability: [{ id: 'slot-1', is_booked: true }],
  };
  vi.stubEnv('CRON_SECRET', 's');
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://app.test');
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) =>
    initiate(new NextRequest(`http://localhost${url}`, { method: init.method, body: init.body as string })));
  for (const level of ['log', 'error'] as const) vi.spyOn(console, level).mockImplementation(() => {});
});

describe('starting a payment from the page', () => {
  it.each(['paymob', 'fawry'] as const)('pays for the booking behind the link with %s', async (provider) => {
    expect(await startFromPage(OLD, provider, 'en')).toMatchObject({ kind: 'started', reference: 'PAY-2026-000002' });
    expect(txns()[1]).toMatchObject({ payable_type: 'booking', payable_id: 'booking-1', provider, amount_egp: 250 });
    // The patient comes back in their language, to the payment that was just made.
    expect(h.created[0]).toMatchObject({
      amount_egp: 250, order_reference: 'PAY-2026-000002',
      return_url: 'https://app.test/en/pay/success?reference=PAY-2026-000002',
    });
  });

  it('passes on the card page and the Fawry code', async () => {
    h.providerResult = { paymentUrl: 'https://card.test' };
    expect(await startFromPage(OLD, 'paymob', 'ar')).toMatchObject({ paymentUrl: 'https://card.test', fawryCode: null });
    h.providerResult = { fawryCode: '9988' };
    expect(await startFromPage(OLD, 'fawry', 'ar')).toMatchObject({ paymentUrl: null, fawryCode: '9988' });
  });

  it('takes a lab payment at the stored amount', async () => {
    Object.assign(txns()[0]!, { payable_type: 'lab_invoice', payable_id: 'routing-1', amount_egp: 120 });
    expect(await startFromPage(OLD, 'fawry', 'ar')).toMatchObject({ kind: 'started' });
    expect(h.created[0]!.amount_egp).toBe(120);
  });

  it('ignores an amount, item or return address chosen by the browser', async () => {
    const res = await post({
      reference: OLD, provider: 'paymob', amount_egp: 1, payable_type: 'clinic_invoice', payable_id: 'invoice-1',
      return_url: 'https://elsewhere.test',
    });
    expect(res.status).toBe(200);
    expect(h.created[0]).toMatchObject({ amount_egp: 250, metadata: { payable_type: 'booking', payable_id: 'booking-1' } });
    expect(h.created[0]!.return_url).toContain('https://app.test/ar/');
  });

  // Until its confirmations are known to work, a patient could pay and stay unpaid.
  it('does not take Vodafone Cash', async () => {
    expect((await post({ reference: OLD, provider: 'vodafone_cash' })).status).toBe(400);
    expect(h.created).toHaveLength(0);
  });

  it('refuses a request without a known payment or method', async () => {
    expect((await post({ payable_type: 'booking', payable_id: 'booking-1', provider: 'fawry', amount_egp: 1 })).status).toBe(400);
    expect((await post(null)).status).toBe(400);
    expect((await post({ reference: OLD, provider: 'cash' })).status).toBe(400);
    expect((await post({ reference: 'PAY-0', provider: 'fawry' })).status).toBe(404);
    expect(h.created).toHaveLength(0);
  });
});

describe('after a second payment was started', () => {
  it('shows as paid under the reference the page was given, and the old link takes no second payment', async () => {
    const started = await startFromPage(OLD, 'fawry', 'ar');
    const reference = started.kind === 'started' ? started.reference : '';
    await complete(reference);

    expect((await pageSees(reference)).status).toBe('completed');
    expect((await pageSees(OLD)).status).toBe('pending');
    expect(await startFromPage(OLD, 'paymob', 'ar')).toEqual({
      kind: 'already_paid', successPath: `/ar/pay/success?reference=${reference}&amount=250&method=fawry`,
    });
    expect(h.created).toHaveLength(1);
  });

  it('keeps a paid booking when the first, abandoned payment expires', async () => {
    const started = await startFromPage(OLD, 'paymob', 'ar');
    await complete(started.kind === 'started' ? started.reference : '');
    h.whatsapp = [];
    txns()[0]!.created_at = '2026-01-01T00:00:00Z';
    await runExpiry();

    expect(txns().map((t) => t.status)).toEqual(['expired', 'completed']);
    expect(h.tables.bookings![0]!.status).toBe('confirmed');
    expect(h.tables.doctor_availability![0]!.is_booked).toBe(true);
    expect(h.whatsapp).toEqual([]);
  });

  it('releases the booking once, when the last open payment expires', async () => {
    await startFromPage(OLD, 'paymob', 'ar');
    txns()[0]!.created_at = '2026-01-01T00:00:00Z';
    await runExpiry();
    expect(h.tables.bookings![0]!.status).toBe('pending');

    txns()[1]!.created_at = '2026-01-01T00:00:00Z';
    await runExpiry();
    expect(h.tables.bookings![0]!.status).toBe('cancelled');
    expect(h.tables.doctor_availability![0]!.is_booked).toBe(false);
    expect(h.whatsapp).toHaveLength(1);
  });
});

describe('what can no longer be paid', () => {
  it('refuses a cancelled booking, and an invoice already paid at the desk', async () => {
    h.tables.bookings![0]!.status = 'cancelled';
    expect(await startFromPage(OLD, 'fawry', 'ar')).toEqual({ kind: 'cancelled' });

    Object.assign(txns()[0]!, { payable_type: 'clinic_invoice', payable_id: 'invoice-1' });
    h.tables.clinic_invoices![0]!.status = 'paid';
    expect(await startFromPage(OLD, 'fawry', 'ar')).toEqual({ kind: 'already_paid', successPath: null });
    expect(h.created).toHaveLength(0);
  });
});
