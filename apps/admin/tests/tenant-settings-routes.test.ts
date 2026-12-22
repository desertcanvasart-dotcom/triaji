import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { NextRequest } from 'next/server';
import * as widget from '@/app/api/admin/widget/route';
import * as settings from '@/app/api/admin/payments/settings/route';
import * as pending from '@/app/api/admin/payments/pending/route';
import * as summary from '@/app/api/admin/payments/summary/route';
import { BROWSER_KEY, SERVICE_KEY, sampleData, startStandInDb, type StandInDb } from './stand-in-db';

let db: StandInDb;

beforeEach(async () => {
  db = await startStandInDb(sampleData());
  process.env['NEXT_PUBLIC_SUPABASE_URL'] = db.url;
  process.env['NEXT_PUBLIC_SUPABASE_ANON_KEY'] = BROWSER_KEY;
  process.env['SUPABASE_SERVICE_ROLE_KEY'] = SERVICE_KEY;
});
afterEach(() => db.close());

function as(user: string | null, body?: unknown, query = '') {
  return new NextRequest(`http://localhost:3001/api${query}`, {
    method: body === undefined ? 'GET' : 'PUT',
    headers: user ? { cookie: `sb-access-token=${user}` } : {},
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
const config = (tenant: string) => db.tables['tenant_config']!.find((r) => r['tenant_id'] === tenant)!;

describe('the stand-in follows the live rules', () => {
  it('gives the browser key nothing, and drops its update without an error', async () => {
    const browser = createClient(db.url, BROWSER_KEY);
    for (const table of ['admin_users', 'tenants', 'tenant_config', 'payment_transactions']) {
      expect((await browser.from(table).select('id')).data).toEqual([]);
    }
    const { error } = await browser.from('tenant_config').update({ logo_url: 'x' }).eq('tenant_id', 'hospital-a');
    expect(error).toBeNull();
    expect(config('hospital-a')['logo_url']).toBeNull();
  });

  it('has no tenant_id on payment_transactions', async () => {
    const { error } = await createClient(db.url, SERVICE_KEY).from('payment_transactions').select('id').eq('tenant_id', 'clinic-a');
    expect(error?.code).toBe('42703');
  });
});

describe('/api/admin/widget', () => {
  it("returns the admin's own hospital and only the needed columns", async () => {
    const res = await widget.GET(as('hospital-admin'));
    expect(await res.json()).toEqual({
      tenant: { slug: 'cairo-hospital' },
      settings: {
        logo_url: null, primary_color: '#0D7A7A', welcome_message_ar: 'أهلاً بيك',
        widget_domains: ['cairo-hospital.com'], booking_mode: 'native',
      },
    });
  });

  it('saves whitelisted fields to the own hospital, whatever tenant is sent', async () => {
    const res = await widget.PUT(
      as('hospital-manager', {
        tenant_id: 'hospital-b', bank_account_iban: 'STOLEN', accepts_online_payment: true,
        primary_color: '#112233', logo_url: '', widget_domains: ['Cairo-Hospital.com', 'cairo-hospital.com'],
      }),
    );
    expect(res.status).toBe(200);
    expect(config('hospital-a')).toMatchObject({
      primary_color: '#112233', logo_url: null, widget_domains: ['cairo-hospital.com'],
      bank_account_iban: 'KEEP', accepts_online_payment: false, welcome_message_ar: 'أهلاً بيك',
    });
    expect(config('hospital-b')['primary_color']).toBe('0D7A7A');
  });

  it.each([
    [{ primary_color: 'red;}' }],
    [{ logo_url: 'javascript:alert(1)' }],
    [{ widget_domains: ['https://cairo.com/'] }],
    [{ booking_mode: 'hybrid' }],
    [{ tenant_id: 'hospital-b' }],
    [null],
  ])('refuses %j', async (body) => {
    const before = structuredClone(db.tables['tenant_config']);
    expect((await widget.PUT(as('hospital-admin', body))).status).toBe(400);
    expect(db.tables['tenant_config']).toEqual(before);
  });

  it('refuses other roles and signed-out callers', async () => {
    expect((await widget.GET(as(null))).status).toBe(401);
    expect((await widget.GET(as('clinic-owner'))).status).toBe(403);
    expect((await widget.PUT(as('lab-owner', { logo_url: '' }))).status).toBe(403);
    expect(await (await widget.GET(as('platform'))).json()).toEqual({ tenant: null, settings: null });
    expect((await widget.PUT(as('platform', { logo_url: '' }))).status).toBe(400);
  });

  it('reports a failed load and a failed save', async () => {
    db.broken.add('tenant_config');
    expect((await widget.GET(as('hospital-admin'))).status).toBe(500);
    expect((await widget.PUT(as('hospital-admin', { logo_url: '' }))).status).toBe(500);
  });
});

describe('/api/admin/payments/settings', () => {
  it("reads the caller's own settings and nothing else", async () => {
    const res = await settings.GET(as('clinic-owner'));
    expect(await res.json()).toEqual({
      settings: {
        accepts_online_payment: true, payment_providers: ['fawry'], fawry_merchant_code: 'FW-A',
        paymob_integration_id: null, vf_merchant_code: null,
      },
    });
  });

  it.each([['clinic-owner', 'clinic-a'], ['lab-owner', 'lab-a']])('saves for %s', async (user, tenant) => {
    const res = await settings.PUT(
      as(user, { tenantId: 'clinic-b', tenant_id: 'clinic-b', bank_account_iban: 'X', fawry_merchant_code: ' FW-NEW ' }),
    );
    expect(res.status).toBe(200);
    expect(config(tenant)).toMatchObject({ fawry_merchant_code: 'FW-NEW', bank_account_iban: 'KEEP' });
    expect(config('clinic-b')['fawry_merchant_code']).toBe('FW-B');
  });

  it('is for owners only', async () => {
    for (const user of ['clinic-billing', 'clinic-reception', 'hospital-admin']) {
      expect((await settings.GET(as(user))).status).toBe(403);
      expect((await settings.PUT(as(user, { accepts_online_payment: true }))).status).toBe(403);
    }
  });

  it('refuses bad values and reports failures', async () => {
    expect((await settings.PUT(as('clinic-owner', { payment_providers: ['cash'] }))).status).toBe(400);
    expect((await settings.PUT(as('clinic-owner', { fawry_merchant_code: { a: 1 } }))).status).toBe(400);
    expect((await settings.PUT(as('clinic-owner', null))).status).toBe(400);
    db.broken.add('tenant_config');
    expect((await settings.GET(as('clinic-owner'))).status).toBe(500);
    expect((await settings.PUT(as('clinic-owner', { accepts_online_payment: true }))).status).toBe(500);
  });
});

describe('/api/admin/payments/pending and summary', () => {
  const refs = async (user: string) =>
    ((await (await pending.GET(as(user))).json()) as { payments: { triaji_reference: string }[] }).payments.map(
      (p) => p.triaji_reference,
    );

  it("lists only the facility's own pending payments, newest first", async () => {
    expect(await refs('clinic-billing')).toEqual(['PAY-2026-000001', 'PAY-2026-000002']);
    expect(await refs('lab-owner')).toEqual(['PAY-2026-000005']);
  });

  it('does not send patient phone numbers', async () => {
    expect(await (await pending.GET(as('clinic-owner'))).text()).not.toContain('+20');
  });

  it("finds own payments behind many of another facility's", async () => {
    const other = db.tables['payment_transactions']!.find((p) => p['payable_id'] === 'booking-b')!;
    for (let i = 0; i < 450; i++) {
      db.tables['payment_transactions']!.push({ ...other, id: `x${i}`, created_at: new Date(Date.now() + 1000 + i).toISOString() });
    }
    expect(await refs('clinic-owner')).toEqual(['PAY-2026-000001', 'PAY-2026-000002']);
  });

  it("totals only the facility's own money", async () => {
    const res = await summary.GET(as('clinic-owner', undefined, '?period=month'));
    expect(await res.json()).toMatchObject({ paidOnline: 150, paidCash: 300, unpaid: 650, totalRevenue: 450 });
  });

  it('refuses other roles and reports failures', async () => {
    expect((await pending.GET(as('clinic-reception'))).status).toBe(403);
    expect((await pending.GET(as('platform'))).status).toBe(400);
    db.broken.add('bookings');
    expect((await pending.GET(as('clinic-owner'))).status).toBe(500);
    expect((await summary.GET(as('clinic-owner'))).status).toBe(500);
    db.broken.clear();
    db.broken.add('clinic_invoices');
    expect((await summary.GET(as('clinic-owner'))).status).toBe(500);
  });
});
