import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import * as doctors from '@/app/api/admin/doctors/route';
import * as doctor from '@/app/api/admin/doctors/[id]/route';
import * as bulk from '@/app/api/admin/doctors/bulk-upload/route';
import * as template from '@/app/api/admin/doctors/csv-template/route';
import { doctorStatus } from '@/lib/doctor-status';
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

const as = (user: string, method: string, body?: BodyInit) =>
  new NextRequest('http://localhost:3001/api', { method, headers: { cookie: `sb-access-token=${user}` }, body });
const params = (id: string) => ({ params: Promise.resolve({ id }) });
const row = (id: string) => db.tables['doctors']!.find((d) => d['id'] === id)!;

/** Exactly what the Add Doctor form sends with only the required fields filled. */
const form = {
  name_ar: 'د. أحمد محمد علي', name_en: '', title_ar: 'د.', title_en: 'Dr.', specialty_id: 'cardiology',
  sub_specialty_ids: [], governorate_id: 'cairo', latitude: null, longitude: null, consultation_fee_egp: null,
  phone: '01012345678', languages: ['ar'], bio_ar: '', bio_en: 'Heart doctor', years_of_experience: 12,
  accepting_new_patients: false, available_for_booking: true,
};

describe('adding a doctor by form', () => {
  it('saves every field, with the fee left empty', async () => {
    const res = await doctors.POST(as('hospital-admin', 'POST', JSON.stringify({ ...form, tenant_id: 'hospital-b' })));
    expect(res.status).toBe(201);
    const { doctor: saved } = await res.json();
    expect(row(saved.id)).toMatchObject({
      tenant_id: 'hospital-a', title_en: 'Dr.', phone: '01012345678', bio_en: 'Heart doctor',
      years_of_experience: 12, accepting_new_patients: false, consultation_fee_egp: null, is_active: true,
    });
    expect(db.tables['doctor_tenants']).toMatchObject([{ doctor_id: saved.id, tenant_id: 'hospital-a', is_primary: true }]);
  });

  it.each([0, -5, 'abc'])('refuses a fee of %j', async (fee) => {
    const res = await doctors.POST(as('hospital-admin', 'POST', JSON.stringify({ ...form, consultation_fee_egp: fee })));
    expect(res.status).toBe(400);
  });

  it('never shows the database wording', async () => {
    db.broken.add('doctors');
    const res = await doctors.POST(as('hospital-admin', 'POST', JSON.stringify(form)));
    expect(res.status).toBe(500);
    expect((await res.json()).error).toMatch(/^We could not save this doctor/);
  });
});

describe('adding doctors by CSV', () => {
  const upload = (csv: string) => {
    const data = new FormData();
    data.append('file', new File([csv], 'doctors.csv', { type: 'text/csv' }));
    return bulk.POST(as('hospital-admin', 'POST', data));
  };

  it('saves the example row of our own template with each value in its column', async () => {
    const res = await upload(await template.GET().text());
    expect(await res.json()).toMatchObject({ inserted: 1, validation_errors: [], insert_errors: [] });
    expect(db.tables['doctors']!.at(-1)).toMatchObject({
      tenant_id: 'hospital-a', specialty_id: 'cardiology', governorate_id: 'cairo', consultation_fee_egp: 400,
      languages: ['ar', 'en'], bio_ar: 'استشاري أمراض القلب والأوعية الدموية', title_ar: 'د.',
      location: 'SRID=4326;POINT(31.2357 30.0444)', accepting_new_patients: true, available_for_booking: true,
    });
  });

  it('names the rows that were not saved, without the database wording', async () => {
    db.broken.add('doctors');
    const { inserted, insert_errors } = await (await upload(await template.GET().text())).json();
    expect(inserted).toBe(0);
    expect(insert_errors[0]).toMatch(/^Not saved, row\(s\) 2: We could not save these doctors/);
  });
});

describe('one hospital and another hospital’s doctor', () => {
  it('cannot view, change or remove them', async () => {
    const before = structuredClone(row('doctor-b'));
    expect((await doctor.GET(as('hospital-admin', 'GET'), params('doctor-b'))).status).toBe(404);
    expect((await doctor.PUT(as('hospital-admin', 'PUT', '{"phone":"1"}'), params('doctor-b'))).status).toBe(404);
    expect((await doctor.DELETE(as('hospital-admin', 'DELETE'), params('doctor-b'))).status).toBe(404);
    expect(row('doctor-b')).toEqual(before);
  });

  it('can view, but not change, one who also works here', async () => {
    db.tables['doctor_tenants']!.push({ doctor_id: 'doctor-b', tenant_id: 'hospital-a', is_primary: false });
    expect((await doctor.GET(as('hospital-admin', 'GET'), params('doctor-b'))).status).toBe(200);
    expect((await doctor.DELETE(as('hospital-admin', 'DELETE'), params('doctor-b'))).status).toBe(404);
  });

  it('refuses an account with no facility', async () => {
    db.tables['admin_users']!.push({ id: 'chain', role: 'chain_owner', tenant_id: null, name: 'c', is_active: true });
    expect((await doctor.GET(as('chain', 'GET'), params('doctor-b'))).status).toBe(404);
  });

  it('still lets the own hospital and the platform admin work', async () => {
    db.tables['doctors']!.push({ id: 'doctor-a', tenant_id: 'hospital-a', name_ar: 'د. منى إبراهيم علي', is_active: true });
    const put = await doctor.PUT(as('hospital-admin', 'PUT', JSON.stringify(form)), params('doctor-a'));
    expect(put.status).toBe(200);
    expect(row('doctor-a')).toMatchObject({ accepting_new_patients: false, consultation_fee_egp: null });
    expect((await doctor.DELETE(as('hospital-admin', 'DELETE'), params('doctor-a'))).status).toBe(200);
    expect(row('doctor-a')['is_active']).toBe(false);
    expect((await doctor.GET(as('platform', 'GET'), params('doctor-b'))).status).toBe(200);
  });
});

describe('the doctor list status', () => {
  it.each([
    ['active', 'shown'],
    ['hidden', 'not-bookable'],
    ['inactive', 'switched-off'],
  ])('filters by %s, and the label agrees', async (status, id) => {
    const base = { tenant_id: 'hospital-a', name_ar: 'د', specialty_id: 'cardiology', governorate_id: 'cairo' };
    db.tables['doctors']!.push(
      { ...base, id: 'shown', is_active: true, available_for_booking: true },
      { ...base, id: 'not-bookable', is_active: true, available_for_booking: false },
      { ...base, id: 'switched-off', is_active: false, available_for_booking: true },
    );
    const request = new NextRequest(`http://localhost:3001/api?status=${status}`, {
      headers: { cookie: 'sb-access-token=hospital-admin' },
    });
    const { doctors: found } = await (await doctors.GET(request)).json();
    expect(found.map((d: { id: string }) => d.id)).toEqual([id]);
    expect(doctorStatus(found[0])).toBe(status);
  });
});
