// A booking waiting for an online payment: how the list shows it, and arriving at the desk.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/admin/bookings/route';
import { POST as checkIn } from '@/app/api/admin/queue/check-in/route';
import { BROWSER_KEY, SERVICE_KEY, sampleData, startStandInDb, type StandInDb } from './stand-in-db';

vi.mock('@/lib/clinic/queue-number', () => ({ assignQueueNumber: async () => 7 }));

let db: StandInDb;

beforeEach(async () => {
  const data = sampleData();
  const booking = (id: string, status: string) => ({
    id, status, tenant_id: 'clinic-a', doctor_id: 'doctor-1', patient_id: 'patient-1', appointment_datetime: '2027-01-10T10:00:00Z',
  });
  data['bookings'] = [
    booking('unpaid', 'pending'),
    booking('ordinary', 'pending'),
    booking('accepted', 'confirmed'),
    booking('expired', 'cancelled'),
  ];
  const payment = data['payment_transactions']![0]!;
  data['payment_transactions'] = [
    { ...payment, id: 'p1', payable_id: 'unpaid', status: 'pending' },
    { ...payment, id: 'p2', payable_id: 'accepted', status: 'pending' },
    { ...payment, id: 'p3', payable_id: 'expired', status: 'expired' },
  ];
  db = await startStandInDb(data);
  process.env['NEXT_PUBLIC_SUPABASE_URL'] = db.url;
  process.env['NEXT_PUBLIC_SUPABASE_ANON_KEY'] = BROWSER_KEY;
  process.env['SUPABASE_SERVICE_ROLE_KEY'] = SERVICE_KEY;
});
afterEach(() => db.close());

const headers = { cookie: 'sb-access-token=clinic-owner' };
const status = (id: string) => db.tables['bookings']!.find((b) => b['id'] === id)!['status'];
const arrive = (booking_id: string) =>
  checkIn(
    new NextRequest('http://localhost:3001/api/admin/queue/check-in', {
      method: 'POST',
      headers,
      body: JSON.stringify({ booking_id }),
    }),
  );

it('the bookings list marks only the one still waiting', async () => {
  const res = await GET(new NextRequest('http://localhost:3001/api/admin/bookings', { headers }));
  const { bookings } = await res.json();
  const marks = Object.fromEntries(bookings.map((b: Record<string, unknown>) => [b['id'], b['awaiting_payment']]));
  expect(marks).toEqual({ unpaid: true, ordinary: false, accepted: false, expired: false });
});

describe('arriving at the desk', () => {
  it.each(['unpaid', 'ordinary', 'accepted'])('confirms and queues: %s', async (id) => {
    expect((await arrive(id)).status).toBe(200);
    expect(status(id)).toBe('confirmed');
    expect(db.tables['clinic_queue']).toHaveLength(1);
  });

  it('does not bring back a booking whose payment ran out', async () => {
    expect((await arrive('expired')).status).toBe(409);
    expect(status('expired')).toBe('cancelled');
    expect(db.tables['clinic_queue']).toEqual([]);
  });
});
