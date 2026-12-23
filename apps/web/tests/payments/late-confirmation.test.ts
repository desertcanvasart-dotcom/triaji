// A confirmation that arrives after the payment expired: the real expiry job gives the slot
// away, then a signed Fawry confirmation comes in through the real route.
import { createHash } from 'crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { StandIn } from './stand-in-db';

const h = vi.hoisted(() => ({
  tables: {}, whatsapp: [] as string[], sms: [] as string[], emails: [] as Record<string, any>[], whatsappWorks: true,
})) as StandIn & { whatsapp: string[]; sms: string[]; emails: Record<string, any>[]; whatsappWorks: boolean };

vi.mock('@triaji/shared/supabase', async () => {
  const { standInClient } = await import('./stand-in-db');
  return { createServerClient: () => standInClient(h) };
});
vi.mock('@/lib/whatsapp/client', () => ({
  sendWhatsAppMessage: async (_: string, m: string) => (h.whatsapp.push(m), { success: h.whatsappWorks }),
}));
vi.mock('@triaji/shared/lib/sms/client', () => ({ sendSMS: async (_: string, m: string) => (h.sms.push(m), { success: true }) }));
vi.mock('@triaji/shared/lib/email/client', () => ({ sendEmail: async (m: Record<string, any>) => (h.emails.push(m), { success: true }) }));
vi.mock('@/lib/chain/patient-recognition', () => ({ getChainForTenant: async () => null, upsertChainPatient: async () => {} }));

import { POST as fawry } from '@/app/api/webhooks/fawry/route';
import { POST as expire } from '@/app/api/cron/payment-expiry/route';
import { NextRequest } from 'next/server';

const REF = 'PAY-2026-000001';
const HOUR = 3_600_000;
const inHours = (n: number) => new Date(Date.now() + n * HOUR).toISOString();
const booking = () => h.tables.bookings![0]!;
const slot = () => h.tables.doctor_availability![0]!;
const payment = () => h.tables.payment_transactions![0]!;

const runExpiry = () =>
  expire(new NextRequest('http://localhost/api/cron/payment-expiry', { method: 'POST', headers: { authorization: 'Bearer s' } }));
const confirm = async () => {
  const signed = `970177${REF}250.00250.00PAIDPAYATFAWRY55fawry-key`;
  const res = await fawry(new NextRequest('http://localhost/api/webhooks/fawry', {
    method: 'POST',
    body: JSON.stringify({
      fawryRefNumber: '970177', merchantRefNumber: REF, paymentAmount: 250, orderAmount: 250, orderStatus: 'PAID',
      paymentMethod: 'PAYATFAWRY', paymentRefrenceNumber: '55',
      messageSignature: createHash('sha256').update(signed).digest('hex'),
    }),
  }));
  expect(await res.json()).toEqual({ received: true, success: true });
};
/** The payment expires; what the patient was told about that is not under test here. */
const expireFirst = async () => {
  await runExpiry();
  expect(payment().status).toBe('expired');
  h.whatsapp = [];
};
const expectNotConfirmed = () => {
  expect(payment()).toMatchObject({ status: 'completed', provider_order_id: '970177' });
  expect(booking().status).toBe('cancelled');
  // One honest message instead of a confirmation and a receipt; the team is told once.
  expect(h.whatsapp).toHaveLength(1);
  expect(h.whatsapp[0]).toContain(REF);
  expect(h.whatsapp[0]).not.toContain('✅');
  expect(h.emails).toHaveLength(1);
  expect(h.emails[0]!.to).toBe('support@doctortrio.online');
  expect(h.emails[0]!.text).toContain(REF);
};

beforeEach(() => {
  const patient = { name_ar: 'منى', phone_number: '+201000000000' };
  Object.assign(h, { whatsapp: [], sms: [], emails: [], whatsappWorks: true, before: null, rpcDown: false });
  h.tables = {
    payment_transactions: [{
      id: 'txn-1', triaji_reference: REF, payable_type: 'booking', payable_id: 'booking-1', patient_id: 'patient-1',
      provider: 'fawry', amount_egp: 250, status: 'pending', created_at: inHours(-25),
    }],
    bookings: [{
      id: 'booking-1', slot_id: 'slot-1', status: 'pending', patient_id: 'patient-1', appointment_datetime: inHours(48),
      notes_ar: 'عندي حساسية', patients: patient, doctors: { name_ar: 'سارة', name_en: 'Sara' },
    }],
    patients: [{ id: 'patient-1', ...patient }],
    doctor_availability: [{ id: 'slot-1', is_booked: true, slot_datetime: inHours(48) }],
  };
  vi.stubEnv('CRON_SECRET', 's');
  vi.stubEnv('FAWRY_SECURITY_KEY', 'fawry-key');
  for (const level of ['log', 'error', 'warn'] as const) vi.spyOn(console, level).mockImplementation(() => {});
});

describe('a payment confirmed after it expired', () => {
  it('takes the slot back and confirms the booking when the slot is still free', async () => {
    await expireFirst();
    expect(slot().is_booked).toBe(false);
    await confirm();
    expect(payment().status).toBe('completed');
    expect(booking()).toMatchObject({ status: 'confirmed', cancelled_by: null, cancellation_reason: null });
    expect(slot().is_booked).toBe(true);
    expect(h.whatsapp).toHaveLength(2); // confirmation and receipt
    expect(h.emails).toHaveLength(0);
  });

  it('does not confirm when another patient has the slot', async () => {
    await expireFirst();
    slot().is_booked = true;
    h.tables.bookings!.push({ id: 'booking-2', slot_id: 'slot-1', status: 'confirmed', patient_id: 'patient-2' });
    await confirm();
    expectNotConfirmed();
    expect(h.tables.bookings![1]!.status).toBe('confirmed');
  });

  it('does not confirm when the time has passed', async () => {
    await expireFirst();
    slot().slot_datetime = inHours(-1);
    await confirm();
    expectNotConfirmed();
    expect(slot().is_booked).toBe(false);
  });

  it('does not confirm a booking without a slot, since nothing shows the time is free', async () => {
    booking().slot_id = null;
    await expireFirst();
    await confirm();
    expectNotConfirmed();
  });

  it.each(['patient', 'clinic', 'doctor'])('does not bring back a booking the %s cancelled', async (who) => {
    Object.assign(booking(), { status: 'cancelled', cancelled_by: who, cancellation_reason: 'other' });
    slot().is_booked = false;
    await confirm();
    expectNotConfirmed();
    expect(booking().cancelled_by).toBe(who);
    expect(slot().is_booked).toBe(false);
  });

  it('brings back a booking that expired before the reason was stored', async () => {
    Object.assign(payment(), { status: 'expired' });
    Object.assign(booking(), { status: 'cancelled', notes_ar: 'تم الإلغاء — انتهت صلاحية الدفع' });
    slot().is_booked = false;
    await confirm();
    expect(booking().status).toBe('confirmed');
  });

  it('records the payment and tells the team when the slot cannot be checked', async () => {
    await expireFirst();
    h.rpcDown = true;
    await confirm();
    expectNotConfirmed();
  });

  it('does not tell a patient whose visit is over that it was cancelled, when the slot cannot be checked', async () => {
    booking().status = 'completed';
    h.rpcDown = true;
    await confirm();
    expect(payment().status).toBe('completed');
    expect(booking().status).toBe('completed');
    expect(h.emails).toHaveLength(1);
    expect(h.whatsapp).toHaveLength(1);
    expect(h.whatsapp[0]).toContain('✅'); // the receipt
  });

  it('sends the message by SMS when WhatsApp refuses it', async () => {
    await expireFirst();
    slot().is_booked = true;
    h.whatsappWorks = false;
    await confirm();
    expect(h.sms).toEqual(h.whatsapp);
  });

  it('does nothing the second time the same confirmation arrives', async () => {
    await expireFirst();
    slot().is_booked = true;
    await confirm();
    await confirm();
    expectNotConfirmed();
  });
});

describe('a payment confirmed in time', () => {
  it('confirms a waiting booking, with or without a slot', async () => {
    booking().slot_id = null;
    await confirm();
    expect(booking().status).toBe('confirmed');
    expect(h.emails).toHaveLength(0);
  });

  it.each(['completed', 'no_show'])('leaves a %s visit as it is', async (status) => {
    booking().status = status;
    await confirm();
    expect(payment().status).toBe('completed');
    expect(booking().status).toBe(status);
    expect(h.emails).toHaveLength(0);
  });
});

describe('the expiry job', () => {
  it('says why it cancelled, and keeps the notes the patient wrote', async () => {
    await runExpiry();
    expect(booking()).toMatchObject({
      status: 'cancelled', cancelled_by: 'system', cancellation_reason: 'payment_expired', notes_ar: 'عندي حساسية',
    });
  });

  it('leaves a payment that is confirmed at the same moment', async () => {
    h.before = { table: 'payment_transactions', run: () => { payment().status = 'completed'; booking().status = 'confirmed'; } };
    await runExpiry();
    expect(payment().status).toBe('completed');
    expect(booking().status).toBe('confirmed');
    expect(slot().is_booked).toBe(true);
    expect(h.whatsapp).toEqual([]);
  });

  it('leaves a booking confirmed just before it is cancelled', async () => {
    h.before = { table: 'bookings', run: () => { booking().status = 'confirmed'; } };
    await runExpiry();
    expect(booking().status).toBe('confirmed');
    expect(slot().is_booked).toBe(true);
    expect(h.whatsapp).toEqual([]);
  });

  it('does not free a slot the patient gave up and somebody else took', async () => {
    Object.assign(booking(), { status: 'cancelled', cancelled_by: 'patient', cancellation_reason: 'other' });
    await runExpiry();
    expect(slot().is_booked).toBe(true);
    expect(booking().cancelled_by).toBe('patient');
    expect(h.whatsapp).toEqual([]);
  });
});
