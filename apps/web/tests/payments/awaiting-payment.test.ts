// Which pending bookings are waiting for an online payment. The database is a stand-in.
import { expect, it, vi } from 'vitest';
import { bookingsAwaitingPayment } from '@triaji/shared/lib/booking/awaiting-payment';
import { standInClient, type Row } from './stand-in-db';

const pay = (payable_id: string, status: string, payable_type = 'booking') => ({ payable_id, status, payable_type });
const ask = async (bookings: Row[], payments: Row[]) => [
  ...(await bookingsAwaitingPayment(standInClient({ tables: { payment_transactions: payments } }) as any, bookings as any)),
];

it.each([
  ['an open payment', [pay('b', 'pending')], ['b']],
  ['one being processed', [pay('b', 'processing')], ['b']],
  ['a first try that expired and a second still open', [pay('b', 'expired'), pay('b', 'pending')], ['b']],
  ['no payment: an ordinary booking', [], []],
  ['only an expired one', [pay('b', 'expired')], []],
  ['paid, with an older try left open', [pay('b', 'pending'), pay('b', 'completed')], []],
  ['an open invoice with the same id', [pay('b', 'pending', 'clinic_invoice')], []],
])('%s', async (_name, payments, expected) => {
  expect(await ask([{ id: 'b', status: 'pending' }], payments)).toEqual(expected);
});

it('not once staff confirmed it, or it was cancelled', async () => {
  const bookings = [{ id: 'a', status: 'confirmed' }, { id: 'b', status: 'cancelled' }];
  expect(await ask(bookings, [pay('a', 'pending'), pay('b', 'pending')])).toEqual([]);
});

it('finds them in a list longer than one request takes', async () => {
  const bookings = Array.from({ length: 250 }, (_, i) => ({ id: `b${i}`, status: 'pending' }));
  expect(await ask(bookings, [pay('b0', 'pending'), pay('b249', 'pending')])).toEqual(['b0', 'b249']);
});

it('a failed read is logged and marks nothing', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const query: Row = { select: () => query, eq: () => query, in: () => query };
  query.then = (done: (v: unknown) => void) => done({ data: null, error: { message: 'down' } });
  const marked = await bookingsAwaitingPayment({ from: () => query } as any, [{ id: 'b', status: 'pending' }]);
  expect(marked.size).toBe(0);
  expect(log).toHaveBeenCalled();
});
