import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import * as slots from '@/app/api/admin/doctors/[id]/slots/route';
import * as bulkSlots from '@/app/api/admin/doctors/[id]/slots/bulk/route';
import * as timeOff from '@/app/api/admin/doctors/[id]/time-off/route';
import * as visitTypes from '@/app/api/admin/doctors/[id]/visit-types/route';
import * as templates from '@/app/api/admin/doctors/[id]/schedule-templates/route';
import * as policy from '@/app/api/admin/doctors/[id]/booking-policy/route';
import * as cancel from '@/app/api/admin/callbacks/cancel/route';
import { BROWSER_KEY, SERVICE_KEY, sampleData, startStandInDb, type StandInDb } from './stand-in-db';

const DAY = 86_400_000;
const inDays = (n: number) => new Date(Date.now() + n * DAY).toISOString();

let db: StandInDb;

beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const seed = sampleData();
  seed['admin_users']!.push({ id: 'no-hospital', role: 'tenant_manager', tenant_id: null, name: 'n', is_active: true });
  seed['doctors']!.push({ id: 'doctor-a', tenant_id: 'hospital-a', name_ar: 'د. منى إبراهيم علي', is_active: true });
  const own = [['a', 'hospital-a'], ['b', 'hospital-b']] as const;
  const each = (extra: Record<string, unknown>) =>
    own.map(([x, tenant_id]) => ({ id: `row-${x}`, doctor_id: `doctor-${x}`, tenant_id, ...extra }));
  Object.assign(seed, {
    doctor_availability: each({ slot_datetime: inDays(20), duration_minutes: 30, is_booked: false }),
    doctor_time_off: each({ starts_at: inDays(30), ends_at: inDays(31) }),
    doctor_visit_types: each({ name: 'Check-up', duration_minutes: 30, is_default: true }),
    doctor_schedule_templates: each({ name: 'Mornings', days_of_week: [1], times: ['09:00'] }),
    doctor_booking_policy: each({ min_notice_minutes: 0, max_advance_days: 77, default_duration_min: 30, buffer_minutes: 0 })
      .map(({ id: _id, ...row }) => row),
    callback_queue: own.map(([x, tenant_id]) => ({ id: `call-${x}`, tenant_id, status: 'scheduled' })),
  });
  db = await startStandInDb(seed);
  process.env['NEXT_PUBLIC_SUPABASE_URL'] = db.url;
  process.env['NEXT_PUBLIC_SUPABASE_ANON_KEY'] = BROWSER_KEY;
  process.env['SUPABASE_SERVICE_ROLE_KEY'] = SERVICE_KEY;
});
afterEach(async () => {
  vi.restoreAllMocks();
  await db.close();
});

type Handler = (request: NextRequest, ctx: { params: Promise<{ id: string }> }) => Promise<Response>;

const send = (handler: Handler, user: string, doctorId: string, body?: unknown) =>
  handler(
    new NextRequest('http://localhost:3001/api', {
      method: body ? 'POST' : 'GET',
      headers: { cookie: `sb-access-token=${user}` },
      body: body ? JSON.stringify(body) : undefined,
    }),
    { params: Promise.resolve({ id: doctorId }) }
  );

const reads: [string, Handler, string][] = [
  ['slots', slots.GET, 'row-b'],
  ['time-off', timeOff.GET, 'row-b'],
  ['visit-types', visitTypes.GET, 'row-b'],
  ['schedule-templates', templates.GET, 'row-b'],
  ['booking-policy', policy.GET, '"max_advance_days":77'],
];

const writes: [string, Handler, string, Record<string, unknown>][] = [
  ['slots', slots.POST, 'doctor_availability', { slot_datetime: inDays(10), duration_minutes: 30 }],
  ['slots/bulk', bulkSlots.POST, 'doctor_availability', { days_of_week: [0, 1, 2, 3, 4, 5, 6], times: ['09:00'], weeks: 1 }],
  ['time-off', timeOff.POST, 'doctor_time_off', { starts_at: inDays(3), ends_at: inDays(4) }],
  ['visit-types', visitTypes.POST, 'doctor_visit_types', { name: 'Follow-up', duration_minutes: 15, is_default: true }],
  ['schedule-templates', templates.POST, 'doctor_schedule_templates', { name: 'New', days_of_week: [2], times: ['10:00'] }],
  ['booking-policy', policy.PUT, 'doctor_booking_policy', { max_advance_days: 5 }],
];

describe.each(reads)('reading %s', (_name, handler, mark) => {
  it('is refused for another hospital’s doctor and for a manager with no hospital', async () => {
    for (const user of ['hospital-admin', 'no-hospital']) {
      const res = await send(handler, user, 'doctor-b');
      expect(res.status).toBe(404);
      expect(await res.text()).not.toContain(mark);
    }
  });

  it('works for the own hospital, the platform admin, and a hospital the doctor also works at', async () => {
    expect((await send(handler, 'hospital-admin', 'doctor-a')).status).toBe(200);
    const res = await send(handler, 'platform', 'doctor-b');
    expect(res.status).toBe(200);
    expect(await res.text()).toContain(mark);
    db.tables['doctor_tenants']!.push({ doctor_id: 'doctor-b', tenant_id: 'hospital-a', is_primary: false });
    expect((await send(handler, 'hospital-admin', 'doctor-b')).status).toBe(200);
  });
});

describe.each(writes)('changing %s', (_name, handler, table, body) => {
  it('is refused, and changes nothing, for anyone but the doctor’s own hospital', async () => {
    db.tables['doctor_tenants']!.push({ doctor_id: 'doctor-b', tenant_id: 'clinic-a', is_primary: false });
    const before = structuredClone(db.tables[table]);
    for (const user of ['hospital-admin', 'no-hospital', 'clinic-owner']) {
      expect((await send(handler, user, 'doctor-b', body)).status).toBe(404);
    }
    expect(db.tables[table]).toEqual(before);
  });

  it('works for the own hospital and the platform admin', async () => {
    for (const [user, doctorId] of [['hospital-admin', 'doctor-a'], ['platform', 'doctor-b']] as const) {
      const before = structuredClone(db.tables[table]);
      expect((await send(handler, user, doctorId, body)).ok).toBe(true);
      expect(db.tables[table]).not.toEqual(before);
    }
  });
});

describe('cancelling an automatic call', () => {
  const stop = (user: string, callbackId: string) =>
    cancel.POST(
      new NextRequest('http://localhost:3001/api', {
        method: 'POST',
        headers: { cookie: `sb-access-token=${user}` },
        body: JSON.stringify({ callbackId }),
      })
    );
  const status = (id: string) => db.tables['callback_queue']!.find((c) => c['id'] === id)!['status'];

  it('is refused for another hospital’s call and for a manager with no hospital', async () => {
    expect((await stop('hospital-admin', 'call-b')).status).toBe(404);
    expect((await stop('no-hospital', 'call-b')).status).toBe(404);
    expect(status('call-b')).toBe('scheduled');
  });

  it('works for the own hospital and the platform admin', async () => {
    expect((await stop('hospital-admin', 'call-a')).status).toBe(200);
    expect((await stop('platform', 'call-b')).status).toBe(200);
    expect([status('call-a'), status('call-b')]).toEqual(['cancelled', 'cancelled']);
  });
});
