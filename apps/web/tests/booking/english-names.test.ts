// What the English chat shows for a matched doctor. The database is a stand-in.
import { beforeEach, expect, it, vi } from 'vitest';

type Row = Record<string, any>;
const h = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, any>[]>, down: false }));

vi.mock('@triaji/shared/supabase', () => ({
  createServerClient: () => ({
    from: (table: string) => {
      let columns = '';
      const answer = () =>
        h.down && columns.includes('title_en') ? { data: null, error: { message: 'down' } } : { data: h.tables[table] ?? [], error: null };
      const query: Row = {
        select: (c: string) => ((columns = c), query),
        single: async () => ({ data: h.tables[table]?.[0] ?? null, error: null }),
        then: (done: (v: unknown) => void) => done(answer()),
      };
      for (const k of ['eq', 'in', 'is', 'order', 'limit']) query[k] = () => query;
      return query;
    },
  }),
}));

import { matchDoctors } from '@/lib/triage/doctor-matcher';
import { slotLabelsEn } from '@/lib/slots';

const match = async () =>
  (await matchDoctors({ specialtyId: 's', patientLat: null, patientLng: null, governorateId: null, tenantId: null }))[0]!;

beforeEach(() => {
  h.down = false;
  h.tables = {
    doctors: [{
      id: 'd', name_ar: 'سامي', name_en: 'Samy', title_ar: null, title_en: null, bio_ar: 'نبذة', bio_en: null, years_of_experience: 12, specialty_id: 's', governorate_id: 'g',
      specialties: { name_en: 'Cardiology' }, governorates: { name_en: 'Cairo' },
    }],
    specialties: [{ id: 's', name_ar: 'قلب' }],
    governorates: [{ id: 'g', name_ar: 'القاهرة' }],
    doctor_locations: [],
  };
});

it('carries the English names beside the Arabic ones', async () => {
  expect(await match()).toMatchObject({
    nameAr: 'سامي', nameEn: 'Samy', specialtyNameEn: 'Cardiology', governorateNameAr: 'القاهرة', governorateNameEn: 'Cairo',
  });
});

it('carries what "View details" shows', async () => {
  expect(await match()).toMatchObject({ bioAr: 'نبذة', bioEn: null, yearsOfExperience: 12 });
});

it("follows the leading clinic, and never pairs one clinic's Arabic with another place's English", async () => {
  const clinic = { id: 'c', doctor_id: 'd', name_ar: 'عيادة', name_en: 'Clinic', address_ar: 'شارع', address_en: 'Street', is_main: true };
  h.tables.doctor_locations = [{ ...clinic, governorates: { name_ar: 'الفيوم', name_en: null } }];
  const doctor = await match();
  expect(doctor).toMatchObject({ governorateNameAr: 'الفيوم', governorateNameEn: null, clinicAddressEn: 'Street' });
  expect(doctor.places![0]).toMatchObject({ nameAr: 'عيادة', nameEn: 'Clinic' });
});

it('still offers the doctor, in Arabic, when the English names cannot be read', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  h.down = true;
  expect((await match()).nameAr).toBe('سامي');
  expect(log).toHaveBeenCalled();
});

it.each([
  ['2026-12-31T17:00:00+00:00', 'Thursday 31 December', '5:00 PM'],
  ['2026-12-31T00:30:00+00:00', 'Thursday 31 December', '12:30 AM'],
])('%s reads as the clinic clock, in any time zone', (iso, day, time) => {
  expect(slotLabelsEn(iso)).toEqual({ day, time: expect.stringMatching(new RegExp(`^${time.replace(' ', '\\s')}$`)) });
});
