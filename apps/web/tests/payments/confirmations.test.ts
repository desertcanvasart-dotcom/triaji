// The payment companies' confirmations, in the shape they really send them, through the
// real routes, signature checks and processor. Only the database is a stand-in.
import { createHash, createHmac } from 'crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, any>;
const h = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, any>[]> }));

vi.mock('@triaji/shared/supabase', () => ({
  createServerClient: () => ({
    from: (table: string) => {
      const tests: ((r: Row) => boolean)[] = [];
      let change: Row | null = null;
      const run = () => {
        const rows = h.tables[table]!.filter((r) => tests.every((ok) => ok(r)));
        if (change) rows.forEach((r) => Object.assign(r, change));
        return structuredClone(rows);
      };
      const query: Row = {
        select: () => query,
        update: (c: Row) => ((change = c), query),
        eq: (k: string, v: unknown) => (tests.push((r) => r[k] === v), query),
        single: async () => {
          const row = run()[0];
          return { data: row ?? null, error: row ? null : { message: 'no rows' } };
        },
        then: (done: (v: unknown) => void) => done({ data: run(), error: null }),
      };
      return query;
    },
  }),
}));
vi.mock('@/lib/whatsapp/client', () => ({ sendWhatsAppMessage: async () => {} }));
vi.mock('@/lib/chain/patient-recognition', () => ({ getChainForTenant: async () => null, upsertChainPatient: async () => {} }));

import { POST as paymob } from '@/app/api/webhooks/paymob/route';
import { POST as fawry } from '@/app/api/webhooks/fawry/route';
import { NextRequest } from 'next/server';

const send = (route: typeof paymob, path: string, body: unknown) =>
  route(new NextRequest(`http://localhost/api/webhooks/${path}`, { method: 'POST', body: JSON.stringify(body) }));
const payment = (reference: string) => h.tables.payment_transactions!.find((t) => t.triaji_reference === reference)!;
const invoice = (id: string) => h.tables.clinic_invoices!.find((i) => i.id === id)!;

beforeEach(() => {
  const txn = { payable_type: 'clinic_invoice', patient_id: 'patient-1', status: 'pending' };
  h.tables = {
    payment_transactions: [
      { ...txn, id: 't1', triaji_reference: 'PAY-SMALL', payable_id: 'inv-small', provider: 'paymob', provider_order_id: '217503754', amount_egp: 100 },
      { ...txn, id: 't2', triaji_reference: 'PAY-BIG', payable_id: 'inv-big', provider: 'paymob', provider_order_id: '217503999', amount_egp: 5000 },
      { ...txn, id: 't3', triaji_reference: 'PAY-FAWRY', payable_id: 'inv-fawry', provider: 'fawry', provider_order_id: '970177', amount_egp: 350 },
    ],
    clinic_invoices: ['inv-small', 'inv-big', 'inv-fawry'].map((id) => ({ id, status: 'issued' })),
    patients: [{ id: 'patient-1', phone_number: '+201000000000' }],
  };
  vi.stubEnv('PAYMOB_HMAC_SECRET', 'paymob-secret');
  vi.stubEnv('FAWRY_SECURITY_KEY', 'fawry-key');
  for (const level of ['log', 'error'] as const) vi.spyOn(console, level).mockImplementation(() => {});
});

describe('Paymob', () => {
  // Field names, nesting and types from the example on Paymob's own page.
  const transaction = (over: Row = {}): Row => ({
    id: 192036465, pending: false, amount_cents: 10000, success: true, is_auth: false, is_capture: false,
    is_standalone_payment: true, is_voided: false, is_refunded: false, is_3d_secure: true, integration_id: 4097558,
    has_parent_transaction: false, created_at: '2024-06-13T11:33:44.592345', currency: 'EGP', error_occured: false,
    owner: 302852, source_data: { pan: '2346', type: 'card', sub_type: 'MasterCard' },
    order: { id: 217503754, amount_cents: 10000, merchant_order_id: 'PAY-SMALL' },
    ...over,
  });
  // Written out by hand in Paymob's documented order, so a wrong order in our code fails here.
  const sign = (t: Row) =>
    createHmac('sha512', 'paymob-secret').update(
      `${t.amount_cents}${t.created_at}${t.currency}${t.error_occured}${t.has_parent_transaction}${t.id}` +
      `${t.integration_id}${t.is_3d_secure}${t.is_auth}${t.is_capture}${t.is_refunded}${t.is_standalone_payment}` +
      `${t.is_voided}${t.order.id}${t.owner}${t.pending}${t.source_data.pan}${t.source_data.sub_type}` +
      `${t.source_data.type}${t.success}`,
    ).digest('hex');
  const confirm = (t: Row, hmac = sign(t)) => send(paymob, `paymob?hmac=${hmac}`, { type: 'TRANSACTION', obj: t });

  it('marks the payment and its invoice paid', async () => {
    const res = await confirm(transaction());
    expect(await res.json()).toEqual({ received: true, success: true });
    expect(payment('PAY-SMALL')).toMatchObject({
      status: 'completed', provider_order_id: '192036465', payment_method_detail: 'card_MasterCard',
    });
    expect(invoice('inv-small').status).toBe('paid');
    // The same confirmation again changes nothing and is still acknowledged.
    expect(await (await confirm(transaction())).json()).toEqual({ received: true, success: true });
  });

  it('records when it was paid, not a time without a zone', async () => {
    const before = Date.now();
    await confirm(transaction());
    expect(Date.parse(payment('PAY-SMALL').completed_at)).toBeGreaterThanOrEqual(before);
  });

  it('refuses a wrong or missing signature, or a body without a transaction', async () => {
    expect((await confirm(transaction(), sign(transaction({ success: false })))).status).toBe(401);
    expect((await send(paymob, 'paymob', { obj: transaction() })).status).toBe(401);
    expect((await send(paymob, `paymob?hmac=${sign(transaction())}`, transaction())).status).toBe(401);
    expect((await send(paymob, 'paymob?hmac=x', null)).status).toBe(401);
    expect(payment('PAY-SMALL').status).toBe('pending');
  });

  it('does not let a small payment pay for a big one by changing the unsigned reference', async () => {
    const t = transaction();
    t.order.merchant_order_id = 'PAY-BIG';
    expect(await (await confirm(t)).json()).toEqual({ received: true, error: 'Payment does not match' });
    expect(payment('PAY-BIG').status).toBe('pending');
    expect(invoice('inv-big').status).toBe('issued');
  });

  it.each([{ amount_cents: 9999 }, { currency: 'USD' }])('does not accept %o for a 100 EGP payment', async (over) => {
    await confirm(transaction(over));
    expect(payment('PAY-SMALL').status).toBe('pending');
  });

  it.each([
    { success: false }, { pending: true }, { is_auth: true }, { is_voided: true }, { is_refunded: true },
    { has_parent_transaction: true },
  ])('acknowledges %o without marking anything paid', async (over) => {
    const res = await confirm(transaction(over));
    expect(res.status).toBe(200);
    expect(payment('PAY-SMALL').status).toBe('pending');
  });
});

describe('Fawry', () => {
  // V2 notification: amounts are JSON numbers, but are signed with two decimals.
  const notification = (over: Row = {}): Row => ({
    requestId: 'c72827d0', fawryRefNumber: '970177', merchantRefNumber: 'PAY-FAWRY', paymentAmount: 352.5,
    orderAmount: 350, fawryFees: 2.5, orderStatus: 'PAID', paymentMethod: 'PAYATFAWRY', paymentRefrenceNumber: '55',
    messageSignature: createHash('sha256').update(`970177PAY-FAWRY352.50350.00${over.orderStatus ?? 'PAID'}PAYATFAWRY55fawry-key`).digest('hex'),
    ...over,
  });

  it('marks the payment and its invoice paid', async () => {
    expect(await (await send(fawry, 'fawry', notification())).json()).toEqual({ received: true, success: true });
    expect(payment('PAY-FAWRY')).toMatchObject({ status: 'completed', provider_order_id: '970177' });
    expect(invoice('inv-fawry').status).toBe('paid');
  });

  it('refuses a changed amount or reference, and ignores an order that is only created', async () => {
    expect((await send(fawry, 'fawry', { ...notification(), orderAmount: 1 })).status).toBe(401);
    expect((await send(fawry, 'fawry', { ...notification(), merchantRefNumber: 'PAY-BIG' })).status).toBe(401);
    expect((await send(fawry, 'fawry', notification({ orderStatus: 'NEW' }))).status).toBe(200);
    expect(h.tables.payment_transactions!.every((t) => t.status === 'pending')).toBe(true);
  });
});
