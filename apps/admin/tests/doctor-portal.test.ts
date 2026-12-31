import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAdminClient } from '@/lib/supabase/server';
import { getSupabaseBrowser } from '@/lib/supabase/browser';
import { doctorPortalUrl } from '@/lib/auth/doctor-portal';
import { signOutHere } from '@/lib/auth/sign-out';
import { BROWSER_KEY, SERVICE_KEY, sampleData, startStandInDb, type StandInDb } from './stand-in-db';

let db: StandInDb;
beforeEach(async () => {
  const data = sampleData();
  data['doctor_accounts'] = [
    { id: 'verified', verification_status: 'verified' },
    { id: 'suspended', verification_status: 'suspended' },
  ];
  db = await startStandInDb(data);
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', db.url);
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', BROWSER_KEY);
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', SERVICE_KEY);
  vi.stubEnv('NEXT_PUBLIC_APP_URL', '');
});
afterEach(async () => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  await db.close();
});

describe('the doctor portal button', () => {
  const url = (id: string, role: 'clinic_owner' | 'clinic_receptionist' | 'platform_admin' = 'clinic_owner') =>
    doctorPortalUrl(createAdminClient(), { id, role });

  it('is for a clinic owner who is a verified doctor', async () => {
    expect(await url('verified')).toBe('https://doctortrio.online/ar/doctor/dashboard');
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'http://localhost:3000/');
    expect(await url('verified')).toBe('http://localhost:3000/ar/doctor/dashboard');
  });

  it.each(['http://localhost:3000', 'http://127.0.0.1:3000/', 'http://0.0.0.0:8080'])(
    'never leads to %s on the live server',
    async (setting) => {
      vi.stubEnv('NODE_ENV', 'production');
      vi.stubEnv('NEXT_PUBLIC_APP_URL', setting);
      expect(await url('verified')).toBe('https://doctortrio.online/ar/doctor/dashboard');
    },
  );

  it('uses a real address on the live server', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://localhost.example.test');
    expect(await url('verified')).toBe('https://localhost.example.test/ar/doctor/dashboard');
  });

  it('is not shown to anyone else', async () => {
    expect(await url('suspended')).toBeNull();
    expect(await url('not-a-doctor')).toBeNull();
    expect(await url('verified', 'clinic_receptionist')).toBeNull();
    expect(await url('verified', 'platform_admin')).toBeNull();
  });
});

it('signing out ends only this session, and clears the panel cookies', async () => {
  const calls: string[] = [];
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    calls.push(`${init?.method ?? 'GET'} ${url.replace(db.url, '')}`);
    if (url.includes('/token?')) {
      return Response.json({
        access_token: 'a.b.c', refresh_token: 'r', token_type: 'bearer', expires_in: 3600,
        user: { id: 'verified', email: 'd@example.test' },
      });
    }
    return new Response(null, { status: 204 });
  });
  const { error } = await getSupabaseBrowser().auth.signInWithPassword({ email: 'd@example.test', password: 'x' });
  expect(error).toBeNull();
  calls.length = 0;
  await signOutHere();
  expect(calls).toEqual(['POST /auth/v1/logout?scope=local', 'DELETE /api/admin/auth/session']);
});
