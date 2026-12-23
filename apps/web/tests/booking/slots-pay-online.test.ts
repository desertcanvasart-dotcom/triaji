// Which slots the chat offers to take payment for. The database is a stand-in.
import { beforeEach, expect, it, vi } from 'vitest';

type Row = Record<string, any>;
const h = vi.hoisted(() => ({ slots: [] as Record<string, any>[], configs: [] as Record<string, any>[] }));

vi.mock('@triaji/shared/supabase', () => ({
  createServerClient: () => ({
    from: (table: string) => {
      const tests: ((r: Row) => boolean)[] = [];
      const source: Record<string, Row[]> = { doctor_availability: h.slots, tenant_config: h.configs };
      const rows = () => (source[table] ?? []).filter((r) => tests.every((ok) => ok(r)));
      const one = async () => ({ data: rows()[0] ?? null, error: null });
      const query: Row = { single: one, maybeSingle: one, then: (done: (v: unknown) => void) => done({ data: rows(), error: null }) };
      for (const k of ['select', 'gte', 'lte', 'in', 'order']) query[k] = () => query;
      query.eq = (k: string, v: unknown) => (tests.push((r) => !(k in r) || r[k] === v), query);
      return query;
    },
  }),
}));
vi.mock('@/lib/time-off', () => ({ fetchTimeOff: async () => [], isSlotBlocked: () => false }));

import { GET } from '@/app/api/doctors/[doctorId]/slots/route';

const slot = (id: string, over: Row = {}) => ({
  id, slot_datetime: '2030-01-06T17:00:00Z', duration_minutes: 30, location_id: null, tenant_id: null,
  doctor_locations: null, doctors: { tenant_id: 'pays', consultation_fee_egp: 300 }, ...over,
});
const offers = async () => {
  const request = { nextUrl: new URL('http://x/api/doctors/d/slots') } as any;
  const { slots } = await (await GET(request, { params: Promise.resolve({ doctorId: 'd' }) })).json();
  return Object.fromEntries(slots.map((s: Row) => [s.id, s.payOnlineEgp]));
};

beforeEach(() => {
  h.configs = [
    { tenant_id: 'pays', accepts_online_payment: true, payment_providers: ['fawry'] },
    { tenant_id: 'off', accepts_online_payment: false, payment_providers: ['fawry'] },
  ];
});

it('offers payment by the clinic each slot is at, at that clinic\'s price', async () => {
  h.slots = [
    slot('doctor-price'),
    slot('place-price', { doctor_locations: { tenant_id: 'pays', visit_fee_egp: 450 } }),
    slot('clinic-off', { doctor_locations: { tenant_id: 'off', visit_fee_egp: 450 } }),
    slot('published-by-off', { tenant_id: 'off' }),
    slot('independent', { doctors: { tenant_id: null, consultation_fee_egp: 300 } }),
    slot('free', { doctor_locations: { tenant_id: 'pays', visit_fee_egp: 0 } }),
    slot('no-price', { doctors: { tenant_id: 'pays', consultation_fee_egp: null } }),
  ];
  expect(await offers()).toEqual({
    'doctor-price': 300, 'place-price': 450, 'clinic-off': null, 'published-by-off': null,
    independent: null, free: null, 'no-price': null,
  });
});
