import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/admin/payments/reminder/route';
import { BROWSER_KEY, SERVICE_KEY, sampleData, startStandInDb, type StandInDb } from './stand-in-db';

const PHONE = '1000000000';
const realFetch = globalThis.fetch;

let db: StandInDb;
/** Messages handed to WhatsApp. Nothing leaves the machine: only the stand-in is reachable. */
let sent: { to: string; text: { body: string }; template?: unknown }[];
let whatsapp: () => Response;

beforeEach(async () => {
  db = await startStandInDb(sampleData());
  sent = [];
  whatsapp = () => Response.json({ messages: [{ id: 'wamid.1' }] });
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', db.url);
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', BROWSER_KEY);
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', SERVICE_KEY);
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://app.example.test');
  vi.stubEnv('WHATSAPP_PROVIDER', 'meta');
  vi.stubEnv('WHATSAPP_PAYMENT_REMINDER_TEMPLATE', '');
  vi.stubEnv('WHATSAPP_API_TOKEN', 'test-token');
  vi.stubEnv('WHATSAPP_PHONE_NUMBER_ID', 'test-number');
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url.startsWith(db.url)) return realFetch(input, init);
    if (url.startsWith('https://graph.facebook.com/')) {
      sent.push(JSON.parse(String(init?.body)));
      return whatsapp();
    }
    throw new Error(`unexpected request to ${url}`);
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(async () => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await db.close();
});

const remind = (user: string | null, body: unknown) =>
  POST(
    new NextRequest('http://localhost:3001/api/admin/payments/reminder', {
      method: 'POST',
      headers: user ? { cookie: `sb-access-token=${user}` } : {},
      body: JSON.stringify(body),
    }),
  );
const payment = (id: string) => ({ payment_transaction_id: id });

describe('POST /api/admin/payments/reminder', () => {
  it("sends the facility's own reminder and keeps the phone number to itself", async () => {
    const res = await remind('clinic-billing', payment('000001'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, recent_chats_only: true });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toBe(`20${PHONE}`);
    for (const part of ['عيادة أ', 'PAY-2026-000001', '250.00', 'https://app.example.test/ar/pay/PAY-2026-000001']) {
      expect(sent[0]!.text.body).toContain(part);
    }
  });

  it('writes in English to a patient who chose English', async () => {
    db.tables['patients']![0]!['patient_profiles'] = { preferred_language: 'en' };
    expect((await remind('clinic-owner', payment('000002'))).status).toBe(200);
    expect(sent[0]!.text.body).toContain('Clinic A');
    expect(sent[0]!.text.body).toContain('/en/pay/PAY-2026-000002');
  });

  it('uses the approved template when one is configured', async () => {
    vi.stubEnv('WHATSAPP_PAYMENT_REMINDER_TEMPLATE', 'payment_reminder');
    const res = await remind('clinic-billing', payment('000001'));
    expect(await res.json()).toEqual({ success: true, recent_chats_only: false });
    db.tables['patients']![0]!['patient_profiles'] = { preferred_language: 'en' };
    expect((await remind('clinic-billing', payment('000001'))).status).toBe(200);
    const template = (code: string, facility: string) => ({
      name: 'payment_reminder',
      language: { code },
      components: [
        { type: 'body', parameters: [facility, 'PAY-2026-000001', '250.00'].map((text) => ({ type: 'text', text })) },
        { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: 'PAY-2026-000001' }] },
      ],
    });
    expect(sent.map((m) => m.template)).toEqual([template('ar', 'عيادة أ'), template('en', 'Clinic A')]);
  });

  it('finds the owner of a lab payment, and lets the platform admin remind for any facility', async () => {
    expect((await remind('lab-owner', payment('000005'))).status).toBe(200);
    expect((await remind('platform', payment('000004'))).status).toBe(200);
    expect(sent[0]!.text.body).toContain('معمل أ');
    expect(sent[1]!.text.body).toContain('عيادة ب');
  });

  it("refuses another facility's payment exactly like a missing one", async () => {
    const other = await remind('clinic-owner', payment('000004'));
    const missing = await remind('clinic-owner', payment('nope'));
    expect([other.status, missing.status]).toEqual([404, 404]);
    expect(await other.json()).toEqual(await missing.json());
    expect((await remind('lab-owner', payment('000001'))).status).toBe(404);
    expect(sent).toEqual([]);
  });

  it('refuses a payment whose booking is gone', async () => {
    db.tables['bookings'] = [];
    expect((await remind('clinic-owner', payment('000001'))).status).toBe(404);
    expect(sent).toEqual([]);
  });

  it.each(['completed', 'expired'])('refuses a %s payment', async (status) => {
    db.tables['payment_transactions']!.find((p) => p['id'] === '000001')!['status'] = status;
    expect((await remind('clinic-owner', payment('000001'))).status).toBe(409);
    expect(sent).toEqual([]);
  });

  it('refuses other roles, signed-out callers, staff without a facility and bad bodies', async () => {
    expect((await remind(null, payment('000001'))).status).toBe(401);
    expect((await remind('clinic-reception', payment('000001'))).status).toBe(403);
    for (const body of [null, {}, payment(''), { payment_transaction_id: 1 }]) {
      expect((await remind('clinic-owner', body)).status).toBe(400);
    }
    db.tables['admin_users']!.find((u) => u['id'] === 'clinic-owner')!['tenant_id'] = null;
    expect((await remind('clinic-owner', payment('000001'))).status).toBe(400);
    expect(sent).toEqual([]);
  });

  it('reports an error when WhatsApp refuses the message or cannot be reached', async () => {
    whatsapp = () => Response.json({ error: { message: 'Re-engagement message' } }, { status: 400 });
    const res = await remind('clinic-owner', payment('000001'));
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain(PHONE);
    whatsapp = () => {
      throw new Error('offline');
    };
    expect((await remind('clinic-owner', payment('000001'))).status).toBe(502);
  });

  it('reports an error when WhatsApp is not set up, instead of only logging', async () => {
    vi.stubEnv('WHATSAPP_API_TOKEN', '');
    expect((await remind('clinic-owner', payment('000001'))).status).toBe(503);
    expect(sent).toEqual([]);
  });

  it('reports missing phone numbers and failed reads', async () => {
    db.broken.add('bookings');
    expect((await remind('clinic-owner', payment('000001'))).status).toBe(500);
    db.broken.clear();
    db.tables['patients']![0]!['phone_number'] = null;
    expect((await remind('clinic-owner', payment('000001'))).status).toBe(400);
    expect(sent).toEqual([]);
  });
});
