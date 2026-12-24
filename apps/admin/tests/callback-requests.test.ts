import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { PATCH } from '@/app/api/admin/callback-requests/[id]/route';
import type { AdminUser } from '@/lib/auth/types';
import { listCallbackRequests } from '@/lib/callback-requests';
import { createAdminClient } from '@/lib/supabase/server';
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

const user = (id: string) => db.tables['admin_users']!.find((u) => u['id'] === id) as unknown as AdminUser;
const list = async (id: string, filter?: string) =>
  (await listCallbackRequests(createAdminClient(), user(id), filter))?.map((r) => r.id);
const mark = (id: string, request: string, status: string) =>
  PATCH(
    new NextRequest('http://localhost:3001/api', {
      method: 'PATCH', headers: { cookie: `sb-access-token=${id}` }, body: JSON.stringify({ status }),
    }),
    { params: Promise.resolve({ id: request }) }
  );
const row = (id: string) => db.tables['callback_requests']!.find((r) => r['id'] === id)!;

describe('patients asking for a call', () => {
  it('shows a hospital only its own requests, whatever filter is asked for', async () => {
    expect(await list('hospital-admin')).toEqual(['call-a']);
    expect(await list('hospital-manager', 'hospital-b')).toEqual(['call-a']);
    expect(await list('platform')).toEqual(['call-a', 'call-b']);
    expect(await list('platform', 'hospital-b')).toEqual(['call-b']);
  });

  it('shows nothing to other roles or to a manager without a hospital', async () => {
    expect(await list('clinic-owner')).toEqual([]);
    user('hospital-manager').tenant_id = null;
    expect(await list('hospital-manager')).toEqual([]);
    expect((await mark('hospital-manager', 'call-a', 'done')).status).toBe(403);
  });

  it('says so when the list cannot be read', async () => {
    db.broken.add('callback_requests');
    expect(await listCallbackRequests(createAdminClient(), user('hospital-admin'))).toBeNull();
  });

  it('records who called, and can be put back', async () => {
    expect((await mark('hospital-manager', 'call-a', 'done')).status).toBe(200);
    expect(row('call-a')).toMatchObject({ status: 'done', handled_by: 'hospital-manager', handled_by_name: 'hospital-manager' });
    expect(row('call-a')['handled_at']).toBeTruthy();
    expect((await mark('hospital-admin', 'call-a', 'new')).status).toBe(200);
    expect(row('call-a')).toMatchObject({ status: 'new', handled_by: null, handled_at: null });
  });

  it('refuses another hospital’s request, other roles and unknown statuses', async () => {
    expect((await mark('hospital-admin', 'call-b', 'done')).status).toBe(404);
    expect((await mark('clinic-owner', 'call-a', 'done')).status).toBe(403);
    expect((await mark('hospital-admin', 'call-a', 'deleted')).status).toBe(400);
    expect([row('call-a')['status'], row('call-b')['status']]).toEqual(['new', 'new']);
  });
});
