import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import * as unit from '@/app/api/admin/icu/units/[id]/route';
import * as units from '@/app/api/admin/icu/units/route';
import * as changes from '@/app/api/admin/icu/units/[id]/changes/route';
import { BROWSER_KEY, SERVICE_KEY, sampleData, startStandInDb, type StandInDb } from './stand-in-db';

let db: StandInDb;

beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  db = await startStandInDb(sampleData());
  process.env['NEXT_PUBLIC_SUPABASE_URL'] = db.url;
  process.env['NEXT_PUBLIC_SUPABASE_ANON_KEY'] = BROWSER_KEY;
  process.env['SUPABASE_SERVICE_ROLE_KEY'] = SERVICE_KEY;
});
afterEach(async () => {
  vi.restoreAllMocks();
  await db.close();
});

const as = (user: string, method: string, body?: object) =>
  new NextRequest('http://localhost:3001/api', {
    method, headers: { cookie: `sb-access-token=${user}` }, body: body && JSON.stringify(body),
  });
const params = (id: string) => ({ params: Promise.resolve({ id }) });
const put = (user: string, id: string, body: object) => unit.PUT(as(user, 'PUT', body), params(id));
const archive = (user: string, id: string) => unit.DELETE(as(user, 'DELETE'), params(id));
const row = (id: string) => db.tables['icu_units']!.find((u) => u['id'] === id)!;
const log = () => db.tables['icu_unit_changes']!;

describe('ICU units', () => {
  it('saves an edit and records who, what was before and after', async () => {
    const res = await put('hospital-admin', 'icu-a', { unit_name_en: 'East ICU', total_beds: 12, floor_en: '3rd floor' });
    expect(res.status).toBe(200);
    expect(row('icu-a')).toMatchObject({ unit_name_en: 'East ICU', total_beds: 12 });
    expect(log()).toHaveLength(1);
    expect(log()[0]).toMatchObject({
      icu_unit_id: 'icu-a', tenant_id: 'hospital-a', action: 'edited', changed_by: 'hospital-admin',
      changed_by_name: 'hospital-admin', before: { unit_name_en: 'General ICU', total_beds: 10 },
      after: { unit_name_en: 'East ICU', total_beds: 12 },
    });
  });

  it('archives and restores, keeping the unit', async () => {
    expect((await archive('hospital-admin', 'icu-a')).status).toBe(200);
    expect(row('icu-a')['is_active']).toBe(false);
    expect((await put('hospital-admin', 'icu-a', { is_active: true })).status).toBe(200);
    expect(row('icu-a')['is_active']).toBe(true);
    expect(log().map((l) => l['action'])).toEqual(['archived', 'restored']);
  });

  it.each(['requested', 'acknowledged', 'accepted', 'en_route'])('will not archive with a transfer %s', async (status) => {
    db.tables['icu_transfer_requests']!.push({ id: 't', icu_unit_id: 'icu-a', status });
    expect((await archive('hospital-admin', 'icu-a')).status).toBe(409);
    expect((await put('hospital-admin', 'icu-a', { is_active: false })).status).toBe(409);
    expect(row('icu-a')['is_active']).toBe(true);
    expect(log()).toEqual([]);
  });

  it('only the Tenant Admin may change a unit, and only their own', async () => {
    db.tables['admin_users']!.push({
      id: 'coordinator', role: 'icu_coordinator', tenant_id: 'hospital-a', name: 'c', is_active: true,
    });
    const before = structuredClone(db.tables['icu_units']);
    for (const user of ['hospital-manager', 'coordinator', 'lab-owner']) {
      expect((await put(user, 'icu-a', { total_beds: 5 })).status).toBe(403);
      expect((await archive(user, 'icu-a')).status).toBe(403);
    }
    expect((await put('hospital-admin', 'icu-b', { total_beds: 5 })).status).toBe(404);
    expect((await archive('hospital-admin', 'icu-b')).status).toBe(404);
    expect(db.tables['icu_units']).toEqual(before);
    expect(log()).toEqual([]);
  });

  it.each([{ total_beds: 3 }, { total_beds: 0 }, { total_beds: 201 }, { total_beds: 2.5 }, { unit_name_ar: ' ' }])(
    'refuses %j', async (body) => {
      expect((await put('hospital-admin', 'icu-a', body)).status).toBe(400);
      expect(log()).toEqual([]);
    });

  it('changes nothing when the change cannot be logged', async () => {
    db.broken.add('icu_unit_changes');
    expect((await put('hospital-admin', 'icu-a', { total_beds: 12 })).status).toBe(500);
    expect(row('icu-a')['total_beds']).toBe(10);
  });

  it('logs a new unit, and shows a hospital only its own history', async () => {
    const created = await units.POST(as('hospital-admin', 'POST', { unit_type: 'ccu', unit_name_ar: 'قلب', total_beds: 6 }));
    expect(created.status).toBe(201);
    expect(log()[0]).toMatchObject({ action: 'created', changed_by_name: 'hospital-admin' });
    db.tables['icu_unit_changes']!.push({ id: 'x', icu_unit_id: 'icu-b', tenant_id: 'hospital-b', action: 'edited' });
    const other = await changes.GET(as('hospital-admin', 'GET'), params('icu-b'));
    expect(await other.json()).toEqual({ changes: [] });
  });
});
