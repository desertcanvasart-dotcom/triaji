// The Bookings page marks bookings that were paid online but have no appointment.
import { afterEach, beforeEach, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/admin/bookings/route';
import { BROWSER_KEY, SERVICE_KEY, sampleData, startStandInDb, type StandInDb } from './stand-in-db';

let db: StandInDb;

beforeEach(async () => {
  const data = sampleData();
  const day = '2027-01-10T10:00:00Z';
  // As the online-payment flow makes them: no facility on the booking.
  data['bookings'] = [
    { id: 'late', tenant_id: null, status: 'cancelled', appointment_datetime: day },
    { id: 'unpaid', tenant_id: null, status: 'cancelled', appointment_datetime: day },
    { id: 'fine', tenant_id: 'clinic-a', status: 'confirmed', appointment_datetime: day },
  ];
  const payment = data['payment_transactions']![0]!;
  data['payment_transactions'] = [
    { ...payment, id: 'p1', payable_id: 'late', status: 'completed', triaji_reference: 'PAY-LATE' },
    { ...payment, id: 'p2', payable_id: 'unpaid', status: 'expired', triaji_reference: 'PAY-EXPIRED' },
    { ...payment, id: 'p3', payable_id: 'fine', status: 'completed', triaji_reference: 'PAY-FINE' },
  ];
  db = await startStandInDb(data);
  process.env['NEXT_PUBLIC_SUPABASE_URL'] = db.url;
  process.env['NEXT_PUBLIC_SUPABASE_ANON_KEY'] = BROWSER_KEY;
  process.env['SUPABASE_SERVICE_ROLE_KEY'] = SERVICE_KEY;
});
afterEach(() => db.close());

const list = (user: string) =>
  GET(new NextRequest('http://localhost:3001/api/admin/bookings', { headers: { cookie: `sb-access-token=${user}` } }));

it('marks only the paid and cancelled one', async () => {
  const { bookings } = await (await list('platform')).json();
  const marks = Object.fromEntries(bookings.map((b: Record<string, unknown>) => [b['id'], b['paid_but_cancelled']]));
  expect(marks).toEqual({ late: 'PAY-LATE', unpaid: null, fine: null });
});

it('says so when the payments cannot be read, instead of hiding the mark', async () => {
  db.broken.add('payment_transactions');
  expect((await list('platform')).status).toBe(500);
});
