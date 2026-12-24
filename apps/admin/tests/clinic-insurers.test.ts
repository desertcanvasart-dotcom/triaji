import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import * as insurers from '@/app/api/admin/invoices/claims/insurers/route';
import { BROWSER_KEY, SERVICE_KEY, sampleData, startStandInDb, type StandInDb } from './stand-in-db';

let db: StandInDb;

/** Clinic A with two doctors; doctor-1 already has AXA from a claim. Clinic B has its own AXA. */
const seed = () => {
  const data = sampleData();
  data['doctors']!.push(
    { id: 'doctor-2', tenant_id: 'clinic-a', name_ar: 'د. هاني', is_active: true },
    { id: 'doctor-c', tenant_id: 'clinic-b', name_ar: 'د. منى', is_active: true },
  );
  data['doctor_insurers'] = [
    { id: 'ins-1', doctor_id: 'doctor-1', name: 'AXA', provider_code: 'axa', coverage_pct: 80, payment_terms_days: null, phone: null, notes: null, active: true },
    { id: 'ins-c', doctor_id: 'doctor-c', name: 'AXA', provider_code: 'axa', coverage_pct: 50, payment_terms_days: 30, phone: null, notes: null, active: true },
  ];
  data['insurance_providers'] = [
    { id: 'p1', code: 'axa', name_ar: 'AXA', is_active: true, sort_order: 1 },
    { id: 'p2', code: 'metlife', name_ar: 'ميتلايف', is_active: true, sort_order: 2 },
  ];
  data['clinic_invoices']!.push({
    id: 'invoice-claim', tenant_id: 'clinic-a', status: 'issued', invoice_number: 'INV-2', invoice_date: '2026-12-01',
    patient_name_ar: 'منى أحمد', doctor_id: 'doctor-1', subtotal_egp: 500, discount_egp: 0, insurance_covered: 400,
    insurance_rejected_egp: 0, insurer_id: 'ins-1',
  });
  data['doctor_visit_types'] = [
    { id: 'type-1', doctor_id: 'doctor-1', name: 'كشف', price_egp: 300 },
    { id: 'type-2', doctor_id: 'doctor-2', name: 'كشف', price_egp: 400 },
    { id: 'type-c', doctor_id: 'doctor-c', name: 'كشف', price_egp: 500 },
  ];
  data['doctor_insurer_prices'] = [];
  data['doctor_insurer_allocations'] = [{ id: 'a1', invoice_id: 'invoice-claim', amount_egp: 150 }];
  return data;
};

beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  db = await startStandInDb(seed());
  process.env['NEXT_PUBLIC_SUPABASE_URL'] = db.url;
  process.env['NEXT_PUBLIC_SUPABASE_ANON_KEY'] = BROWSER_KEY;
  process.env['SUPABASE_SERVICE_ROLE_KEY'] = SERVICE_KEY;
});
afterEach(async () => {
  vi.restoreAllMocks();
  await db.close();
});

const as = (user: string, body?: unknown) =>
  new NextRequest('http://localhost:3001/api', {
    method: body === undefined ? 'GET' : 'POST',
    headers: { cookie: `sb-access-token=${user}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const rows = (doctor: string) => db.tables['doctor_insurers']!.filter((r) => r['doctor_id'] === doctor);

describe("the clinic's insurance companies", () => {
  it("lists the clinic's own companies with what each still owes", async () => {
    const res = await insurers.GET(as('clinic-owner'));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.doctors).toBe(2);
    expect(data.insurers).toEqual([
      expect.objectContaining({ name: 'AXA', coverage_pct: 80, doctors: 1, outstanding: 250, active: true }),
    ]);
    expect(data.suggestions).toEqual(['ميتلايف']);
  });

  it('adds a new company to every doctor of the clinic, and to no other clinic', async () => {
    const res = await insurers.POST(as('clinic-billing', { name: ' ميتلايف ', coverage_pct: '70', payment_terms_days: '45', phone: '0100', notes: 'موافقة مسبقة' }));
    expect(res.status).toBe(200);
    for (const doctor of ['doctor-1', 'doctor-2']) {
      expect(rows(doctor)).toContainEqual(
        expect.objectContaining({ name: 'ميتلايف', provider_code: 'metlife', coverage_pct: 70, payment_terms_days: 45, phone: '0100', notes: 'موافقة مسبقة', active: true }),
      );
    }
    expect(rows('doctor-c')).toHaveLength(1);
  });

  it('changing a company updates the doctors who have it and gives it to the rest', async () => {
    const res = await insurers.POST(as('clinic-owner', { was: 'axa', name: 'AXA Egypt', coverage_pct: 90, payment_terms_days: '', active: false }));
    expect(res.status).toBe(200);
    expect(rows('doctor-1')).toEqual([expect.objectContaining({ id: 'ins-1', name: 'AXA Egypt', coverage_pct: 90, active: false })]);
    expect(rows('doctor-2')).toEqual([expect.objectContaining({ name: 'AXA Egypt', provider_code: 'axa', coverage_pct: 90, active: false })]);
    expect(rows('doctor-c')).toEqual([expect.objectContaining({ name: 'AXA', coverage_pct: 50, active: true })]);
  });

  it('refuses a name the clinic already has, a company it does not have, and bad figures', async () => {
    expect((await insurers.POST(as('clinic-owner', { name: 'axa' }))).status).toBe(409);
    expect((await insurers.POST(as('clinic-owner', { was: 'Bupa', name: 'Bupa' }))).status).toBe(404);
    expect((await insurers.POST(as('clinic-owner', { name: '' }))).status).toBe(400);
    expect((await insurers.POST(as('clinic-owner', { name: 'Bupa', coverage_pct: 120 }))).status).toBe(400);
    expect((await insurers.POST(as('clinic-owner', { name: 'Bupa', payment_terms_days: 2.5 }))).status).toBe(400);
    expect(db.tables['doctor_insurers']).toHaveLength(2);
  });

  it("saves the contract: a discount for every doctor and an agreed price on each doctor's own visit type", async () => {
    const res = await insurers.POST(
      as('clinic-owner', { was: 'AXA', name: 'AXA', coverage_pct: 80, discount_pct: '15', prices: { 'type-1': '200', 'type-2': 250, 'type-c': 1 } }),
    );
    expect(res.status).toBe(200);
    expect(rows('doctor-1')[0]).toMatchObject({ discount_pct: 15 });
    expect(rows('doctor-2')[0]).toMatchObject({ discount_pct: 15 });
    const prices = db.tables['doctor_insurer_prices']!;
    expect(prices).toHaveLength(2);
    expect(prices).toContainEqual(expect.objectContaining({ insurer_id: 'ins-1', visit_type_id: 'type-1', price_egp: 200 }));
    expect(prices).toContainEqual(expect.objectContaining({ insurer_id: rows('doctor-2')[0]!['id'], visit_type_id: 'type-2', price_egp: 250 }));

    const listed = (await (await insurers.GET(as('clinic-owner'))).json()) as { insurers: { discount_pct: number; prices: object }[]; visit_types: { id: string }[] };
    expect(listed.insurers[0]).toMatchObject({ discount_pct: 15, prices: { 'type-1': 200, 'type-2': 250 } });
    expect(listed.visit_types.map((v) => v.id).sort()).toEqual(['type-1', 'type-2']);

    // An emptied price is removed; the other stays.
    await insurers.POST(as('clinic-owner', { was: 'AXA', name: 'AXA', discount_pct: '', prices: { 'type-1': '', 'type-2': 250 } }));
    expect(db.tables['doctor_insurer_prices']).toEqual([expect.objectContaining({ visit_type_id: 'type-2', price_egp: 250 })]);
    expect(rows('doctor-1')[0]).toMatchObject({ discount_pct: null });
  });

  it('refuses a bad discount or agreed price', async () => {
    expect((await insurers.POST(as('clinic-owner', { was: 'AXA', name: 'AXA', discount_pct: 0 }))).status).toBe(400);
    expect((await insurers.POST(as('clinic-owner', { was: 'AXA', name: 'AXA', discount_pct: 101 }))).status).toBe(400);
    expect((await insurers.POST(as('clinic-owner', { was: 'AXA', name: 'AXA', prices: { 'type-1': -5 } }))).status).toBe(400);
    expect(db.tables['doctor_insurer_prices']).toHaveLength(0);
  });

  it('still lists and saves companies on a database without the contract columns', async () => {
    await db.close();
    db = await startStandInDb(seed(), 0, { doctor_insurers: ['discount_pct'], doctor_insurer_prices: null });
    process.env['NEXT_PUBLIC_SUPABASE_URL'] = db.url;
    const listed = await insurers.GET(as('clinic-owner'));
    expect(listed.status).toBe(200);
    expect((await listed.json()).insurers[0]).toMatchObject({ name: 'AXA', discount_pct: null, prices: {} });
    const saved = await insurers.POST(as('clinic-owner', { was: 'AXA', name: 'AXA', coverage_pct: 70, discount_pct: 10, prices: { 'type-1': 200 } }));
    expect(saved.status).toBe(200);
    expect(rows('doctor-1')[0]).toMatchObject({ coverage_pct: 70 });
    expect(rows('doctor-2')).toHaveLength(1);
  });

  it('is closed to the front desk and to other kinds of provider', async () => {
    expect((await insurers.GET(as('clinic-reception'))).status).toBe(403);
    expect((await insurers.POST(as('clinic-reception', { name: 'Bupa' }))).status).toBe(403);
    expect((await insurers.GET(as('lab-owner'))).status).toBe(403);
    expect(db.tables['doctor_insurers']).toHaveLength(2);
  });
});
