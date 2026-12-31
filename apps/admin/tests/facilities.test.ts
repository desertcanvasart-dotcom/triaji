import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import * as facilities from '@/app/api/admin/facilities/route';
import * as open from '@/app/open/[tenantId]/route';
import * as verify from '@/app/api/admin/auth/verify/route';
import * as approvals from '@/app/api/admin/provider-approvals/route';
import * as approval from '@/app/api/admin/provider-approvals/[tenantId]/route';
import { middleware } from '@/middleware';
import { BROWSER_KEY, SERVICE_KEY, sampleData, startStandInDb, type StandInDb } from './stand-in-db';

const mail = vi.hoisted(() => ({ sent: [] as Array<{ to: string; html: string }> }));
vi.mock('@triaji/shared/lib/email/client', () => ({
  sendEmail: async (m: { to: string; html: string }) => void mail.sent.push(m),
}));

// Real ids: the auth admin API refuses to delete anything else.
const DOCTOR = '55555555-5555-4555-8555-555555555555';
const NEW_LOGIN = '66666666-6666-4666-8666-666666666666';
const LAB = '11111111-1111-4111-8111-111111111111';
const PHARMACY = '22222222-2222-4222-8222-222222222222';
const STRANGER_LAB = '33333333-3333-4333-8333-333333333333';
const SIGN_UP = '44444444-4444-4444-8444-444444444444';

const tenant = (id: string, name: string, tier: string, is_active: boolean) => ({
  id, name_ar: name, name_en: name, slug: name, tier, is_active, created_at: '2026-12-30T00:00:00Z',
});

/** DOCTOR owns clinic-a, with an approved lab and a pharmacy still waiting. */
function seed() {
  const data = sampleData();
  data['admin_users']!.find((u) => u['role'] === 'clinic_owner')!['id'] = DOCTOR;
  data['tenants']!.push(
    tenant(LAB, 'my-lab', 'lab', true),
    tenant(PHARMACY, 'my-pharmacy', 'pharmacy', false),
    tenant(STRANGER_LAB, 'stranger-lab', 'lab', true),
    tenant(SIGN_UP, 'sign-up', 'lab', false),
  );
  for (const t of data['tenants']!) t['is_active'] ??= true;
  data['admin_users']!.push({
    id: NEW_LOGIN, role: 'lab_owner', tenant_id: SIGN_UP, name: 'New', email: 'new@example.test', is_active: false,
  });
  data['admin_facilities'] = [
    { user_id: DOCTOR, tenant_id: LAB, role: 'lab_owner', created_at: '1' },
    { user_id: DOCTOR, tenant_id: PHARMACY, role: 'pharmacy_owner', created_at: '2' },
    { user_id: 'someone-else', tenant_id: STRANGER_LAB, role: 'lab_owner', created_at: '3' },
  ];
  data['doctor_accounts'] = [{ id: DOCTOR, verification_status: 'verified' }];
  return data;
}

let db: StandInDb;
async function start(without: Record<string, string[] | null> = {}) {
  db = await startStandInDb(seed(), 0, without);
  process.env['NEXT_PUBLIC_SUPABASE_URL'] = db.url;
  process.env['NEXT_PUBLIC_SUPABASE_ANON_KEY'] = BROWSER_KEY;
  process.env['SUPABASE_SERVICE_ROLE_KEY'] = SERVICE_KEY;
}
beforeEach(async () => {
  mail.sent = [];
  await start();
});
afterEach(() => db.close());

function req(user: string, opts: { facility?: string; path?: string; method?: string; body?: unknown; cookies?: string } = {}) {
  const cookie = [`sb-access-token=${user}`, opts.facility && `admin-facility=${opts.facility}`, opts.cookies];
  return new NextRequest(`http://localhost:3001${opts.path ?? '/api'}`, {
    method: opts.method ?? 'GET',
    headers: { cookie: cookie.filter(Boolean).join('; ') },
    ...(opts.body === undefined ? {} : { body: JSON.stringify(opts.body) }),
  });
}
const whoAmI = async (user: string, facility?: string) => {
  const { role, tenant_id } = await (await verify.GET(req(user, { facility }))).json();
  return [role, tenant_id];
};
const user = (id: string) => db.tables['admin_users']!.find((u) => u['id'] === id);
const tenantRow = (id: string) => db.tables['tenants']!.find((t) => t['id'] === id);

describe('which facility the login works on', () => {
  it('is its own clinic until another is chosen', async () => {
    expect(await whoAmI(DOCTOR)).toEqual(['clinic_owner', 'clinic-a']);
    expect(await whoAmI(DOCTOR, LAB)).toEqual(['lab_owner', LAB]);
  });

  it.each([
    ['one waiting for approval', PHARMACY],
    ["someone else's", STRANGER_LAB],
    ['nonsense', "x' or 1=1"],
  ])('falls back to the clinic for %s', async (_what, facility) => {
    expect(await whoAmI(DOCTOR, facility)).toEqual(['clinic_owner', 'clinic-a']);
  });

  it('never moves staff, other logins or a demoted owner', async () => {
    expect(await whoAmI('clinic-reception', LAB)).toEqual(['clinic_receptionist', 'clinic-a']);
    expect(await whoAmI('lab-owner', LAB)).toEqual(['lab_owner', 'lab-a']);
    expect(await whoAmI('platform', LAB)).toEqual(['platform_admin', null]);
    user(DOCTOR)!['role'] = 'clinic_receptionist';
    expect(await whoAmI(DOCTOR, LAB)).toEqual(['clinic_receptionist', 'clinic-a']);
  });

  it('stops with the login itself', async () => {
    user(DOCTOR)!['is_active'] = false;
    expect((await verify.GET(req(DOCTOR, { facility: LAB }))).status).toBe(403);
  });

  it('keeps clinics working before migration 110', async () => {
    await db.close();
    await start({ admin_facilities: null });
    expect(await whoAmI(DOCTOR, LAB)).toEqual(['clinic_owner', 'clinic-a']);
    expect((await (await facilities.GET(req(DOCTOR))).json()).facilities).toHaveLength(1);
    expect((await approvals.GET(req('platform'))).status).toBe(200);
  });
});

describe('switching', () => {
  it('lists the approved ones, own clinic first', async () => {
    const list = await (await facilities.GET(req(DOCTOR, { facility: LAB }))).json();
    expect(list.facilities.map((f: { id: string }) => f.id)).toEqual(['clinic-a', LAB]);
    expect(list.current).toBe(LAB);
    expect((await (await facilities.GET(req('clinic-reception'))).json()).facilities).toEqual([]);
  });

  it('goes there and back, and refuses the rest', async () => {
    const go = (tenant_id: unknown, facility?: string) =>
      facilities.POST(req(DOCTOR, { method: 'POST', body: { tenant_id }, facility }));
    const there = await go(LAB);
    expect(await there.json()).toEqual({ home: '/lab/dashboard' });
    expect(there.cookies.get('admin-facility')).toMatchObject({ value: LAB, httpOnly: true });
    expect(await (await go('clinic-a', LAB)).json()).toEqual({ home: '/clinic/dashboard' });
    for (const id of [PHARMACY, STRANGER_LAB, undefined]) {
      const res = await go(id);
      expect(res.status).toBe(403);
      expect(res.cookies.get('admin-facility')).toBeUndefined();
    }
  });

  it('opens from the doctor portal link', async () => {
    const link = async (tenantId: string) =>
      open.GET(req(DOCTOR, { path: `/open/${tenantId}` }), { params: Promise.resolve({ tenantId }) });
    const lab = await link(LAB);
    expect(lab.headers.get('location')).toBe('http://localhost:3001/lab/dashboard');
    expect(lab.cookies.get('admin-facility')?.value).toBe(LAB);
    const stranger = await link(STRANGER_LAB);
    expect(stranger.headers.get('location')).toBe('http://localhost:3001/clinic/dashboard');
    expect(stranger.cookies.get('admin-facility')).toBeUndefined();
  });

  it('the page gate follows at once, past its own cache', async () => {
    const page = (path: string, facility?: string, cookies?: string) =>
      middleware(req(DOCTOR, { path, facility, cookies }));
    const clinic = await page('/clinic/dashboard');
    expect(clinic.headers.get('x-admin-role')).toBe('clinic_owner');
    const cache = `admin-mw-cache=${clinic.cookies.get('admin-mw-cache')!.value}`;
    expect((await page('/lab/dashboard', undefined, cache)).status).toBe(403);
    const lab = await page('/lab/dashboard', LAB, cache);
    expect([lab.headers.get('x-admin-role'), lab.headers.get('x-admin-tenant-id')]).toEqual(['lab_owner', LAB]);
    expect((await page('/lab/dashboard', STRANGER_LAB, cache)).status).toBe(403);
  });
});

describe('approvals', () => {
  const params = (tenantId: string) => ({ params: Promise.resolve({ tenantId }) });
  const approve = (id: string) => approval.POST(req('platform', { method: 'POST' }), params(id));
  const reject = (id: string) => approval.DELETE(req('platform', { method: 'DELETE' }), params(id));

  it('lists both kinds with who asked', async () => {
    const { pending } = await (await approvals.GET(req('platform'))).json();
    const by = Object.fromEntries(pending.map((p: { id: string }) => [p.id, p]));
    expect(Object.keys(by).sort()).toEqual([PHARMACY, SIGN_UP]);
    expect(by[PHARMACY]).toMatchObject({ existing_login: true, admin_user: { email: 'clinic-owner@example.test' } });
    expect(by[SIGN_UP]).toMatchObject({ existing_login: false, admin_user: { email: 'new@example.test' } });
  });

  it("approving a doctor's facility opens it and leaves the clinic alone", async () => {
    const before = structuredClone(user(DOCTOR));
    expect((await approve(PHARMACY)).status).toBe(200);
    expect(await whoAmI(DOCTOR, PHARMACY)).toEqual(['pharmacy_owner', PHARMACY]);
    expect(user(DOCTOR)).toEqual(before);
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]).toMatchObject({ to: 'clinic-owner@example.test' });
    expect(mail.sent[0]!.html).toContain('you already use');
  });

  it("rejecting a doctor's facility never touches the doctor's login", async () => {
    expect((await reject(PHARMACY)).status).toBe(200);
    expect(tenantRow(PHARMACY)).toBeUndefined();
    expect(db.deletedLogins).toEqual([]);
    expect(await whoAmI(DOCTOR)).toEqual(['clinic_owner', 'clinic-a']);
  });

  it('an outside registration still works as before', async () => {
    expect((await approve(SIGN_UP)).status).toBe(200);
    expect(user(NEW_LOGIN)!['is_active']).toBe(true);
    expect(mail.sent[0]!.html).toContain('you registered');
  });

  it('rejecting an outside registration removes its login', async () => {
    expect((await reject(SIGN_UP)).status).toBe(200);
    expect(db.deletedLogins).toEqual([NEW_LOGIN]);
    expect(user(NEW_LOGIN)).toBeUndefined();
  });

  it('refuses to reject a clinic that was live, and never deletes a doctor', async () => {
    tenantRow('clinic-a')!['is_active'] = false;
    expect((await reject('clinic-a')).status).toBe(409);
    expect(user(DOCTOR)).toBeDefined();
    for (const u of db.tables['admin_users']!) if (u['tenant_id'] === 'clinic-a') u['is_active'] = false;
    expect((await reject('clinic-a')).status).toBe(200);
    expect(db.deletedLogins).toEqual([]);
  });
});
