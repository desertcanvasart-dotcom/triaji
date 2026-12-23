// Every way a patient or doctor books must leave the booking with its clinic, or the
// clinic's screens (which filter on tenant_id) never list it. The database is a stand-in.
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, any>;
const h = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, any>[]>,
  /** The booking's clinic at the moment its payment is started. */
  clinicAtPayment: undefined as unknown,
  payment: null as Record<string, any> | null,
  slotReadFails: false,
  paymentFails: false,
  messages: 0,
}));

const STATUSES = ['pending', 'confirmed', 'cancelled', 'completed', 'no_show'];

vi.mock('@triaji/shared/supabase', () => ({
  createServerClient: () => ({
    // What the SQL function does: it takes the slot, and never sets tenant_id.
    rpc: async (_name: string, args: Row) => {
      const slot = h.tables.doctor_availability!.find((s) => s.id === args.p_slot_id);
      if (!slot) return { data: [{ success: false, booking_id: null, error_code: 'SLOT_NOT_FOUND' }], error: null };
      h.tables.bookings!.push({
        id: 'booking-1', tenant_id: null, slot_id: slot.id, doctor_id: args.p_doctor_id, patient_id: args.p_patient_id,
        session_id: args.p_session_id, appointment_datetime: '2030-01-06T17:00:00Z', status: 'pending',
      });
      return { data: [{ success: true, booking_id: 'booking-1', error_code: null }], error: null };
    },
    from: (table: string) => {
      const tests: ((r: Row) => boolean)[] = [];
      let change: Row | null = null;
      const run = () => {
        if (table === 'doctor_availability' && h.slotReadFails) return { data: null, error: { message: 'down' } };
        // The live booking_status type has no other values: the whole update is refused.
        if (change && table === 'bookings' && 'status' in change && !STATUSES.includes(change.status)) {
          return { data: null, error: { message: `invalid input value for enum booking_status: "${change.status}"` } };
        }
        const rows = (h.tables[table] ?? []).filter((r) => tests.every((ok) => ok(r)));
        if (change) rows.forEach((r) => Object.assign(r, change));
        return { data: structuredClone(rows), error: null };
      };
      const one = async () => {
        const { data, error } = run();
        return { data: data?.[0] ?? null, error };
      };
      const query: Row = {
        select: () => query,
        update: (c: Row) => ((change = c), query),
        eq: (k: string, v: unknown) => (tests.push((r) => r[k] === v), query),
        is: (k: string, v: unknown) => (tests.push((r) => r[k] === v), query),
        single: one,
        maybeSingle: one,
        then: (done: (v: unknown) => void) => done(run()),
      };
      return query;
    },
  }),
}));
vi.mock('@/lib/time-off', () => ({ slotIdIsBlocked: async () => false }));
vi.mock('@triaji/shared/lib/whatsapp/client', () => ({
  sendWhatsAppMessage: async () => (h.messages++, { success: true }),
  maskPhone: (p: string) => p,
}));
vi.mock('@/lib/chain/patient-recognition', () => ({ getChainForTenant: async () => null, upsertChainPatient: async () => {} }));
vi.mock('@/lib/his/crypto', () => ({ decryptCredentials: () => ({}) }));
vi.mock('@triaji/his-adapters', () => ({
  getAdapter: () => ({ createBooking: async () => ({ success: true, hisBookingRef: 'HIS-1' }) }),
}));
vi.mock('@/lib/payments/initiate', () => ({
  initiatePayment: async (params: Row) => {
    h.payment = params;
    h.clinicAtPayment = h.tables.bookings![0]!.tenant_id;
    if (h.paymentFails) return { ok: false, status: 502, error: 'provider down' };
    return { ok: true, reference: 'PAY-1', paymentUrl: null };
  },
}));

import { createBooking, createBookingPaymentPending, createDirectBooking } from '@/lib/booking/engine';

const input = { sessionId: 'session-1', doctorId: 'doctor-1', slotId: 'slot-1', patientName: 'منى علي', phoneNumber: '01000000000' };
const direct = { doctorId: 'doctor-1', slotId: 'slot-1', patientName: 'منى علي', phoneNumber: '01000000000' };
const booking = () => h.tables.bookings![0]!;
const slotAt = (slot: string | null, place: string | null, doctor: string | null) => {
  h.tables.doctor_availability = [
    { id: 'slot-1', his_slot_id: 'HS-1', tenant_id: slot, doctor_locations: { tenant_id: place }, doctors: { tenant_id: doctor } },
  ];
  h.tables.doctors = [{ id: 'doctor-1', name_ar: 'سامي', tenant_id: doctor, consultation_fee_egp: 300, his_doctor_id: 'HD-1' }];
};

const takesPayment = (tenant_id: string) => ({ tenant_id, accepts_online_payment: true, payment_providers: ['paymob'] });

beforeEach(() => {
  h.tables = {
    triage_sessions: [{ id: 'session-1', patient_id: 'patient-1', tenant_id: null }],
    patients: ['clinic-doctor', 'clinic-slot', 'clinic-page', null].map((tenant_id, i) => ({
      id: `patient-${i + 1}`, phone_number: '01000000000', tenant_id,
    })),
    bookings: [],
    tenant_config: ['clinic-doctor', 'clinic-slot', 'clinic-place', 'clinic-chat'].map(takesPayment),
  };
  h.clinicAtPayment = undefined;
  h.payment = null;
  h.slotReadFails = false;
  h.paymentFails = false;
  h.messages = 0;
  slotAt(null, null, 'clinic-doctor');
  for (const level of ['error', 'warn'] as const) vi.spyOn(console, level).mockImplementation(() => {});
});

describe('the booking carries its clinic', () => {
  it('when paid online, before the payment starts', async () => {
    await createBookingPaymentPending(input);
    expect(booking().tenant_id).toBe('clinic-doctor');
    expect(h.clinicAtPayment).toBe('clinic-doctor');
  });

  it('when booked from the chat', async () => {
    await createBooking(input);
    expect(booking()).toMatchObject({ tenant_id: 'clinic-doctor', status: 'confirmed' });
  });

  it('when booked through the hospital system', async () => {
    h.tables.triage_sessions![0]!.tenant_id = 'clinic-doctor';
    h.tables.his_integrations = [{ id: 'his-1', tenant_id: 'clinic-doctor', sync_enabled: true, credentials_encrypted: 'x' }];
    await createBooking(input);
    expect(booking()).toMatchObject({ tenant_id: 'clinic-doctor', his_booking_ref: 'HIS-1', booking_source: 'his_api' });
  });

  it('when booked directly, by a patient or by the doctor', async () => {
    slotAt('clinic-slot', null, 'clinic-doctor');
    await createDirectBooking({ ...direct, bookedBy: { role: 'doctor', userId: 'u1', name: 'سامي' } });
    expect(booking()).toMatchObject({ tenant_id: 'clinic-slot', patient_id: 'patient-2', booked_by_role: 'doctor' });
  });

  it("and a clinic's own booking page keeps that clinic", async () => {
    await createDirectBooking({ ...direct, tenantId: 'clinic-page' });
    expect(booking().tenant_id).toBe('clinic-page');
  });
});

describe('a booking paid online', () => {
  it('stays pending, and unconfirmed to the patient, until it is paid', async () => {
    const result = await createBookingPaymentPending(input);
    expect(result).toMatchObject({ status: 'payment_pending', paymentReference: 'PAY-1' });
    expect(booking().status).toBe('pending');
    expect(h.messages).toBe(0);
    expect(console.error).not.toHaveBeenCalled();
  });

  it('is an ordinary confirmed booking when the payment cannot start, and the caller is told so', async () => {
    h.paymentFails = true;
    const result = await createBookingPaymentPending(input);
    expect(result).toMatchObject({ status: 'confirmed', bookingId: 'booking-1', confirmationChannel: 'whatsapp' });
    expect(result).not.toHaveProperty('paymentReference');
    expect(booking()).toMatchObject({ status: 'confirmed', tenant_id: 'clinic-doctor' });
    expect(h.messages).toBe(1);
  });
});

describe('a clinic that cannot be paid online gets an ordinary booking', () => {
  const config = () => h.tables.tenant_config!.find((c) => c.tenant_id === 'clinic-doctor')!;
  it.each([
    ['online payment is off', () => (config().accepts_online_payment = false)],
    ['no method is enabled', () => (config().payment_providers = [])],
    ['the only method is one we do not offer', () => (config().payment_providers = ['vodafone_cash'])],
    ['it has no settings', () => (h.tables.tenant_config = [])],
    ['it books through its own hospital system', () => (h.tables.his_integrations = [{ tenant_id: 'clinic-doctor', sync_enabled: true }])],
    ['the doctor is independent, whatever the chat is', () => {
      slotAt(null, null, null);
      h.tables.triage_sessions![0]!.tenant_id = 'clinic-chat';
    }],
  ])('%s', async (_name, change) => {
    change();
    const result = await createBookingPaymentPending(input);
    expect(h.payment).toBeNull();
    expect(result).toMatchObject({ status: 'confirmed' });
    expect(h.tables.bookings).toHaveLength(1);
    expect(h.messages).toBe(1);
  });
});

it("the payment uses the clinic's method and the chat's language", async () => {
  await createBookingPaymentPending(input, 'en');
  expect(h.payment).toMatchObject({ provider: 'paymob', payableId: 'booking-1', amountEgp: 300, lang: 'en' });
});

describe('which clinic', () => {
  it.each([
    ['the one that published the slot', 'clinic-slot', 'clinic-place', 'clinic-doctor', 'clinic-slot'],
    ["else the one the slot's place is linked to", null, 'clinic-place', 'clinic-doctor', 'clinic-place'],
    ["else the doctor's own", null, null, 'clinic-doctor', 'clinic-doctor'],
    ['none for an independent doctor', null, null, null, null],
  ])('%s', async (_name, slot, place, doctor, expected) => {
    slotAt(slot, place, doctor);
    await createBookingPaymentPending(input);
    expect(booking().tenant_id).toBe(expected);
  });

  it('never the clinic whose chat the patient came from', async () => {
    h.tables.triage_sessions![0]!.tenant_id = 'clinic-chat';
    slotAt(null, null, null);
    await createBookingPaymentPending(input);
    expect(booking().tenant_id).toBeNull();
  });

  it('if it cannot be read, nothing is booked', async () => {
    h.slotReadFails = true;
    await expect(createBookingPaymentPending(input)).rejects.toThrow();
    expect(h.tables.bookings).toEqual([]);
  });
});
