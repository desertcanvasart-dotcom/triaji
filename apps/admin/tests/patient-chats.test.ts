import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminUser } from '@/lib/auth/types';
import { countChatsSince, listPatientChats } from '@/lib/patient-chats';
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
const chats = (id: string, filter?: string) => listPatientChats(createAdminClient(), user(id), filter);
const ids = async (id: string, filter?: string) => (await chats(id, filter))?.map((c) => c.id);

describe('patient chats', () => {
  it('lists the hospital’s own recent chats that have consent, emergencies first', async () => {
    expect(await ids('hospital-admin')).toEqual(['chat-emergency', 'chat-routine']);
    expect(await ids('hospital-manager', 'hospital-b')).toEqual(['chat-emergency', 'chat-routine']);
  });

  it('lets the platform admin see every hospital, but not chats with no hospital', async () => {
    expect(await ids('platform')).toEqual(['chat-emergency', 'chat-routine', 'chat-b']);
    expect(await ids('platform', 'hospital-b')).toEqual(['chat-b']);
  });

  it('shows nothing to other roles or to a manager without a hospital', async () => {
    expect(await ids('clinic-owner')).toEqual([]);
    user('hospital-manager').tenant_id = null;
    expect(await ids('hospital-manager')).toEqual([]);
  });

  it('gives a summary only, with no name, number or patient id', async () => {
    const [emergency, routine] = (await chats('hospital-admin'))!;
    expect(emergency).toMatchObject({
      emergency: true, complaint: null, symptoms: ['chest pain'], outcome: 'Told to call 123',
    });
    expect(routine).toEqual({
      id: 'chat-routine', startedAt: expect.any(String), emergency: false, urgency: 'routine', specialty: 'Cardiology',
      complaint: 'صداع', symptoms: [], outcome: 'Finished, not booked',
    });
  });

  it('counts the week’s chats, and says so when the database fails', async () => {
    const week = new Date(Date.now() - 7 * 86_400_000);
    expect(await countChatsSince(createAdminClient(), 'hospital-a', week)).toBe(3);
    expect(await countChatsSince(createAdminClient(), null, week)).toBe(5);
    db.broken.add('triage_sessions');
    expect(await countChatsSince(createAdminClient(), 'hospital-a', week)).toBeNull();
    expect(await chats('hospital-admin')).toBeNull();
  });
});
