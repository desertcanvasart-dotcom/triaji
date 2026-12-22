// Chats opened from a hospital's link. The database is a small stand-in.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  rpc: {} as Record<string, unknown[]>,
  rpcArgs: [] as Record<string, unknown>[],
  broken: new Set<string>(),
  counters: new Map<string, string>(),
}));

/** Just enough of the query builder: eq, in, order, limit, insert, update. */
vi.mock('@triaji/shared/supabase', () => ({
  createServerClient: () => ({
    rpc: async (name: string, args: Row) => {
      h.rpcArgs.push(args);
      return { data: (h.rpc[name] ?? []).slice(0, args['p_limit'] as number), error: null };
    },
    from: (table: string) => {
      const tests: ((r: Row) => boolean)[] = [];
      let max = Infinity;
      let write: ((rows: Row[]) => Row[] | { code: string; message: string }) | null = null;
      const run = () => {
        if (h.broken.has(table)) return { data: null, error: { code: 'XX000', message: 'down' } };
        const rows = (h.tables[table] ??= []).filter((r) => tests.every((t) => t(r))).slice(0, max);
        const out = write ? write(rows) : rows;
        return Array.isArray(out) ? { data: out, error: null } : { data: null, error: out };
      };
      const one = async () => {
        const { data, error } = run();
        return { data: data?.[0] ?? null, error };
      };
      const q = {
        select: () => q,
        order: () => q,
        limit: (n: number) => ((max = n), q),
        // 'doctors.specialty_id' looks inside the joined doctor.
        eq: (col: string, v: unknown) => {
          tests.push((r) => col.split('.').reduce<unknown>((o, k) => (o as Row)?.[k], r) === v);
          return q;
        },
        in: (col: string, list: unknown[]) => (tests.push((r) => list.includes(r[col])), q),
        insert: (row: Row) => {
          write = () => {
            const rows = h.tables[table]!;
            if (table === 'callback_requests' && rows.some((r) => r['session_id'] === row['session_id'])) {
              return { code: '23505', message: 'duplicate' };
            }
            const saved = { id: `${table}-${rows.length + 1}`, ...(table === 'callback_requests' && { status: 'new' }), ...row };
            rows.push(saved);
            return [saved];
          };
          return q;
        },
        update: (change: Row) => ((write = (rows) => rows.map((r) => Object.assign(r, change))), q),
        single: one,
        maybeSingle: one,
        then: (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve(run()).then(ok, bad),
      };
      return q;
    },
  }),
}));
vi.mock('next/navigation', () => ({ usePathname: () => '/ar/chat', useRouter: () => ({}) }));
vi.mock('@/lib/cache/redis', () => ({
  redis: {
    get: async (k: string) => h.counters.get(k) ?? null,
    set: async (k: string, v: string) => void h.counters.set(k, v),
  },
}));
vi.mock('@/lib/cache/session-cache', () => ({
  getCachedSession: async () => null, cacheSession: async () => {}, updateCachedSession: async () => {},
  invalidateSessionCache: async () => {},
}));

import { CHAT_CONSENT, CONSENT_VERSION } from '@triaji/shared/constants/consent';
import ChatClient from '@/components/chat/ChatClient';
import { POST as callback } from '@/app/api/session/callback/route';
import { POST as startChat } from '@/app/api/session/route';
import { matchDoctors } from '@/lib/triage/doctor-matcher';

const HOSPITAL = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
let logs: unknown[][] = [];

const doctor = (id: string, tenant_id: string | null, specialty_id = 'heart'): Row => ({
  id, tenant_id, name_ar: id, specialty_id, is_active: true, accepting_new_patients: true, rating_avg: 4,
});

beforeEach(() => {
  h.rpc = {};
  h.rpcArgs = [];
  h.broken.clear();
  h.counters.clear();
  const linked = doctor('linked', null);
  h.tables = {
    tenants: [
      { id: HOSPITAL, slug: 'cairo-hospital', is_active: true },
      { id: OTHER, slug: 'closed-hospital', is_active: false },
    ],
    patients: [], triage_sessions: [], callback_requests: [], doctor_locations: [],
    specialties: [{ id: 'heart', name_ar: 'قلب' }], governorates: [],
    doctors: [doctor('independent', null), doctor('other', OTHER), doctor('own', HOSPITAL), linked],
    doctor_tenants: [
      { doctor_id: 'linked', tenant_id: HOSPITAL, doctors: linked },
      { doctor_id: 'other', tenant_id: OTHER, doctors: doctor('other', OTHER) },
    ],
  };
  logs = [];
  for (const level of ['log', 'error', 'warn'] as const) {
    vi.spyOn(console, level).mockImplementation((...args) => void logs.push(args));
  }
});

const post = (handler: (request: never) => Promise<Response>, body: unknown) =>
  handler(new Request('http://localhost/api', { method: 'POST', body: JSON.stringify(body) }) as never);

describe('the hospital link', () => {
  it.each([['slug', 'cairo-hospital'], ['id', HOSPITAL]])('saves the hospital on the chat, by %s', async (_, value) => {
    const res = await post(startChat, { patientId: null, tenantId: value, channel: 'app' });
    expect((await res.json()).session.tenant_id).toBe(HOSPITAL);
  });

  it.each([undefined, '', 'no-such-hospital', 'closed-hospital', OTHER, 5])(
    'starts the general chat for %s', async (value) => {
      const res = await post(startChat, { patientId: null, tenantId: value });
      expect([res.status, (await res.json()).session.tenant_id]).toEqual([200, null]);
    });

  it('does not quietly start the general chat when the hospital cannot be looked up', async () => {
    h.broken.add('tenants');
    expect((await post(startChat, { tenantId: 'cairo-hospital' })).status).toBe(500);
    expect(h.tables['triage_sessions']).toEqual([]);
  });
});

describe('consent', () => {
  const start = async (body: object) => (await (await post(startChat, body)).json()).session as Row;

  it('is saved on the chat with the time and the wording agreed to, for guests too', async () => {
    const chat = await start({ patientId: null, consentVersion: CONSENT_VERSION });
    expect(chat['consent_version']).toBe(CONSENT_VERSION);
    expect(Date.parse(chat['consent_given_at'] as string)).toBeGreaterThan(Date.now() - 60_000);
  });

  it.each([undefined, '', 'some-older-wording', true])('is not recorded for %s', async (consentVersion) => {
    const chat = await start({ patientId: null, consentVersion });
    expect(chat).not.toHaveProperty('consent_given_at');
    expect(chat).not.toHaveProperty('consent_version');
  });

  it.each(['ar', 'en'] as const)('names storage, the AI service, the hospital and 123 in %s, before any question', (lang) => {
    const html = renderToStaticMarkup(createElement(ChatClient, { lang }));
    for (const point of CHAT_CONSENT.points[lang]) expect(html).toContain(point);
    expect(html).toContain('href="tel:123"');
    expect(html).toContain(`href="/${lang}/privacy"`);
    expect(html).not.toContain('<input');
  });
});

describe('doctors offered', () => {
  const match = async (extra: object = {}) =>
    (await matchDoctors({
      specialtyId: 'heart', patientLat: null, patientLng: null, governorateId: null, tenantId: HOSPITAL, ...extra,
    })).map((d) => d.id).sort();
  const near = { patientLat: 30, patientLng: 31 };

  it('are only the hospital’s own and linked doctors', async () => {
    expect(await match()).toEqual(['linked', 'own']);
  });

  it('leave out nearby independent doctors, even when they fill the first page', async () => {
    h.rpc['find_doctors_near'] = [...Array.from({ length: 8 }, (_, i) => doctor(`independent-${i}`, null)), doctor('own', HOSPITAL)];
    h.rpc['find_doctors_by_governorate'] = h.rpc['find_doctors_near'];
    expect(await match(near)).toEqual(['own']);
    expect(await match({ governorateId: 'cairo' })).toEqual(['own']);
  });

  it('are none when the hospital has none in the specialty, or the lookup fails', async () => {
    h.rpc['find_doctors_near'] = [doctor('independent', null)];
    expect(await match({ specialtyId: 'skin', ...near })).toEqual([]);
    h.broken.add('doctors').add('doctor_tenants');
    expect(await match(near)).toEqual([]);
  });

  it('stay as they were without a hospital', async () => {
    h.rpc['find_doctors_near'] = [doctor('independent', null)];
    expect(await match({ tenantId: null, ...near })).toEqual(['independent']);
    expect(h.rpcArgs[0]).toMatchObject({ p_limit: 5, p_tenant_id: null });
    expect(await match({ tenantId: null })).toHaveLength(4);
  });
});

describe('asking the hospital to call', () => {
  const chat = (extra: Row = {}) =>
    h.tables['triage_sessions']!.push({
      id: 'chat', tenant_id: HOSPITAL, status: 'completed', emergency_triggered: false,
      determined_specialty_id: 'heart', urgency_level: 'urgent', ...extra,
    });
  const ask = (extra: object = {}) => post(callback, { sessionId: 'chat', name: 'Test Patient', phone: '010 0000 0000', ...extra });

  it('saves the request for the chat’s hospital, ignoring any hospital the caller names', async () => {
    chat();
    expect((await ask({ tenantId: OTHER, tenant_id: OTHER })).status).toBe(200);
    expect(h.tables['callback_requests']).toEqual([expect.objectContaining({
      tenant_id: HOSPITAL, session_id: 'chat', patient_name: 'Test Patient', phone: '01000000000',
      specialty_id: 'heart', urgency_level: 'urgent',
    })]);
  });

  it('keeps one request per chat and lets the patient correct it until staff have called', async () => {
    chat();
    await ask();
    expect((await ask({ phone: '01111111111' })).status).toBe(200);
    expect(h.tables['callback_requests']).toHaveLength(1);
    expect(h.tables['callback_requests']![0]!['phone']).toBe('01111111111');
    h.tables['callback_requests']![0]!['status'] = 'done';
    await ask({ phone: '01222222222' });
    expect(h.tables['callback_requests']![0]!['phone']).toBe('01111111111');
  });

  it.each([
    ['an emergency', { emergency_triggered: true }],
    ['an escalated chat', { status: 'escalated' }],
    ['an unfinished chat', { status: 'active' }],
    ['a chat with no hospital', { tenant_id: null }],
  ])('refuses %s', async (_, extra) => {
    chat(extra);
    expect((await ask()).status).toBe(409);
    expect(h.tables['callback_requests']).toEqual([]);
  });

  it('refuses an unknown chat, a bad name and a number that is not a mobile', async () => {
    chat();
    expect((await ask({ sessionId: 'nope' })).status).toBe(409);
    expect((await ask({ name: ' ' })).status).toBe(400);
    expect((await ask({ phone: '0223456789' })).status).toBe(400);
    expect((await ask({ phone: '+9665000000' })).status).toBe(400);
    expect(h.tables['callback_requests']).toEqual([]);
  });

  it('limits repeats, reports a failed save, and never logs the name or number', async () => {
    chat();
    h.broken.add('callback_requests');
    expect((await ask()).status).toBe(500);
    await ask();
    await ask();
    expect((await ask()).status).toBe(429);
    expect(JSON.stringify(logs)).not.toMatch(/Test Patient|0100/);
  });
});
