// A clinic owner asks for one more facility: /api/doctor/facilities against the stand-in database.
import { afterEach, beforeEach, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from '@/app/api/doctor/facilities/route';
import { BROWSER_KEY, SERVICE_KEY, sampleData, startStandInDb, type StandInDb } from '../../../admin/tests/stand-in-db';

let db: StandInDb;
async function start(without: Record<string, string[] | null> = {}) {
  const data = sampleData();
  data['doctor_accounts'] = [
    { id: 'clinic-owner', verification_status: 'verified' },
    { id: 'clinic-reception', verification_status: 'verified' },
  ];
  db = await startStandInDb(data, 0, without);
  process.env['NEXT_PUBLIC_SUPABASE_URL'] = db.url;
  process.env['NEXT_PUBLIC_SUPABASE_ANON_KEY'] = BROWSER_KEY;
  process.env['SUPABASE_SERVICE_ROLE_KEY'] = SERVICE_KEY;
}
beforeEach(() => start());
afterEach(() => db.close());

const url = 'http://localhost:3000/api/doctor/facilities?locale=en';
const headers = (user: string) => ({ cookie: `sb-access-token=${user}` });
const list = async (user = 'clinic-owner') => (await GET(new NextRequest(url, { headers: headers(user) }))).json();
const ask = (body: unknown, user = 'clinic-owner') =>
  POST(new NextRequest(url, { method: 'POST', headers: headers(user), body: JSON.stringify(body) }));
const added = () => db.tables['tenants']!.filter((t) => t['is_active'] === false);

it.each([
  ['lab', 'lab', 'lab_owner'],
  ['pharmacy', 'pharmacy', 'pharmacy_owner'],
  ['hospital', 'basic', 'tenant_admin'],
])('%s: saved switched off, tied to the same login, clinic untouched', async (type, tier, role) => {
  const before = structuredClone(db.tables['admin_users']);
  expect((await ask({ type, name_ar: 'منشأة النور', name_en: 'Al Nour' })).status).toBe(201);
  expect(added()).toMatchObject([{ tier, slug: 'al-nour', name_en: 'Al Nour' }]);
  expect(db.tables['admin_facilities']).toMatchObject([{ user_id: 'clinic-owner', tenant_id: added()[0]!['id'], role }]);
  expect(db.tables['tenant_config']!.some((c) => c['tenant_id'] === added()[0]!['id'])).toBe(true);
  expect(db.tables['admin_users']).toEqual(before);
  expect(await list()).toMatchObject({ canAdd: true, facilities: [{ type, approved: false }] });
});

it('one request of a type at a time, another after approval', async () => {
  await ask({ type: 'lab', name_ar: 'معمل واحد' });
  expect((await ask({ type: 'lab', name_ar: 'معمل اتنين' })).status).toBe(409);
  expect((await ask({ type: 'pharmacy', name_ar: 'صيدلية' })).status).toBe(201);
  for (const t of added()) t['is_active'] = true;
  expect((await ask({ type: 'lab', name_ar: 'معمل اتنين' })).status).toBe(201);
});

it.each([
  [{ type: 'insurance', name_ar: 'شركة تأمين' }],
  [{ type: 'constructor', name_ar: 'شركة تأمين' }],
  [{ type: 'lab', name_ar: 'م' }],
  [null],
])('refuses %j', async (body) => {
  expect((await ask(body)).status).toBe(400);
  expect(added()).toEqual([]);
});

it('only for a signed-in doctor who owns a clinic', async () => {
  expect((await ask({ type: 'lab', name_ar: 'معمل' }, 'nobody')).status).toBe(401);
  expect((await ask({ type: 'lab', name_ar: 'معمل' }, 'lab-owner')).status).toBe(401);
  expect((await ask({ type: 'lab', name_ar: 'معمل' }, 'clinic-reception')).status).toBe(403);
  expect(await list('clinic-reception')).toEqual({ facilities: [], canAdd: false });
  expect(added()).toEqual([]);
});

it('leaves nothing behind when it fails, and is hidden before migration 110', async () => {
  db.broken.add('tenant_config');
  expect((await ask({ type: 'lab', name_ar: 'معمل' })).status).toBe(500);
  expect(added()).toEqual([]);
  await db.close();
  await start({ admin_facilities: null });
  expect(await list()).toEqual({ facilities: [], canAdd: false });
  expect((await ask({ type: 'lab', name_ar: 'معمل' })).status).toBe(503);
  expect(added()).toEqual([]);
});
