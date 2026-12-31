// Platform admins hear about every facility request, from the public form and from a doctor.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { BROWSER_KEY, SERVICE_KEY, sampleData, startStandInDb, type StandInDb } from '../../../admin/tests/stand-in-db';

const h = vi.hoisted(() => ({ sent: [] as Array<{ to: string; subject: string; html: string; text?: string }>, mode: 'ok' }));
vi.mock('@triaji/shared/lib/email/client', () => ({
  sendEmail: async (m: (typeof h.sent)[number]) => {
    if (h.mode === 'throws') throw new Error('down');
    h.sent.push(m);
    return { success: h.mode === 'ok', error: 'refused' };
  },
}));
vi.mock('@/lib/cache/redis', () => ({ redis: { get: async () => null, set: async () => 'OK' } }));

import { POST as signUp } from '@/app/api/provider/register/route';
import { POST as addFacility } from '@/app/api/doctor/facilities/route';

let db: StandInDb;
beforeEach(async () => {
  Object.assign(h, { sent: [], mode: 'ok' });
  const data = sampleData();
  data['admin_users']!.push({ ...data['admin_users']!.find((u) => u['id'] === 'platform')!, id: 'left', email: 'left@example.test', is_active: false });
  data['doctor_accounts'] = [{ id: 'clinic-owner', name_ar: 'د. سارة', verification_status: 'verified' }];
  db = await startStandInDb(data);
  process.env['NEXT_PUBLIC_SUPABASE_URL'] = db.url;
  process.env['NEXT_PUBLIC_SUPABASE_ANON_KEY'] = BROWSER_KEY;
  process.env['SUPABASE_SERVICE_ROLE_KEY'] = SERVICE_KEY;
});
afterEach(() => db.close());

const form = {
  facility_name: 'Nile <b>Lab</b>', facility_type: 'lab', contact_name: 'Mona', email: 'mona@example.test',
  phone: '01000000000', password: 'secret-pass-1', locale: 'en',
};
const post = (url: string, body: unknown) =>
  new NextRequest(`http://localhost:3000${url}`, {
    method: 'POST', headers: { cookie: 'sb-access-token=clinic-owner' }, body: JSON.stringify(body),
  });
const register = (extra = {}) => signUp(post('/api/provider/register', { ...form, ...extra }));
const add = () => addFacility(post('/api/doctor/facilities', { type: 'pharmacy', name_ar: 'صيدلية النور', name_en: 'Al Nour' }));
const alerts = () => h.sent.filter((m) => m.subject.startsWith('New facility'));

describe('the alert', () => {
  it('goes to active platform admins for a public signup, next to the facility’s own email', async () => {
    expect((await register()).status).toBe(200);
    expect(alerts().map((m) => m.to)).toEqual(['platform@example.test']);
    const [alert] = alerts();
    expect(alert!.subject).toBe('New facility waiting for approval: Laboratory');
    for (const part of ['Mona', 'mona@example.test', '01000000000', 'public signup form', '/provider-approvals']) {
      expect(alert!.html).toContain(part);
      expect(alert!.text).toContain(part);
    }
    expect(h.sent.map((m) => m.to)).toContain('mona@example.test');
    for (const m of h.sent) {
      expect(m.html).not.toContain('<b>Lab');
      expect(m.html + m.text).not.toContain('secret-pass-1');
    }
  });

  it('goes out for a doctor’s request too', async () => {
    expect((await add()).status).toBe(201);
    expect(h.sent).toHaveLength(1);
    expect(h.sent[0]!.to).toBe('platform@example.test');
    for (const part of ['Al Nour (صيدلية النور)', 'Pharmacy', 'د. سارة', 'clinic-owner@example.test', 'already has a clinic']) {
      expect(h.sent[0]!.html).toContain(part);
    }
  });

  it('is not sent when nothing was saved', async () => {
    expect((await register({ email: 'lab-owner@example.test' })).status).toBe(409);
    expect((await register({ phone: '1' })).status).toBe(400);
    expect(h.sent).toEqual([]);
  });

  it('goes to the team when there is no platform admin', async () => {
    db.tables['admin_users'] = db.tables['admin_users']!.filter((u) => u['role'] !== 'platform_admin');
    await add();
    expect(alerts().map((m) => m.to)).toEqual(['support@doctortrio.online']);
  });

  it.each(['fails', 'throws'])('never loses the request when email %s', async (mode) => {
    h.mode = mode;
    expect((await register()).status).toBe(200);
    expect((await add()).status).toBe(201);
    expect(db.tables['tenants']!.filter((t) => t['is_active'] === false)).toHaveLength(2);
  });
});
