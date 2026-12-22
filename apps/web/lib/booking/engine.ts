/**
 * Booking Engine
 *
 * Handles the full booking flow: validate → reserve → notify → confirm.
 * Supports three booking modes:
 *   - native:          Standard DoctorTrio booking (default)
 *   - his_integration: Book via HIS API, store reference
 *   - hybrid:          Try HIS first, fall back to native on failure
 */

import { createServerClient } from '@triaji/shared/supabase';
import { sendWhatsAppMessage, maskPhone } from '@triaji/shared/lib/whatsapp/client';
import { sendSMS } from '@/lib/sms/client';
import {
  bookingConfirmationMessage,
  smsConfirmationMessage,
  type BookingTemplateData,
} from '@/lib/whatsapp/templates';
import type { ConfirmChannel } from '@triaji/shared/types';
import { getAdapter } from '@triaji/his-adapters';
import { slotIdIsBlocked } from '@/lib/time-off';
import type { PaymentProvider } from '@triaji/payment-adapters';
import { OFFERED_PAYMENT_PROVIDERS } from '@triaji/shared/constants/payment';
import { initiatePayment } from '@/lib/payments/initiate';
import type { HisAdapterConfig } from '@triaji/his-adapters';
import { decryptCredentials } from '@/lib/his/crypto';
import { getChainForTenant, upsertChainPatient } from '@/lib/chain/patient-recognition';
import { PLACE_EMBED, clinicOfSlot, mapUrl, onePlace, placeAddressAr, placeFee } from '@/lib/booking/place';

type BookingMode = 'native' | 'his_integration' | 'hybrid';

const ARABIC_DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'] as const;
const ARABIC_MONTHS = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
] as const;

function formatTimeAr(date: Date): string {
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const isPM = hours >= 12;
  const displayHour = hours === 0 ? 12 : hours > 12 ? hours - 12 : hours;
  const minuteStr = minutes > 0 ? `:${String(minutes).padStart(2, '0')}` : ':00';
  return `${displayHour}${minuteStr} ${isPM ? 'مساءً' : 'صباحاً'}`;
}

export interface BookingInput {
  sessionId: string;
  doctorId: string;
  slotId: string;
  patientName: string;
  phoneNumber: string;
  notes?: string;
}

export interface BookingResult {
  bookingId: string;
  appointmentDatetime: string;
  doctorNameAr: string;
  specialtyNameAr: string;
  clinicAddressAr: string | null;
  consultationFeeEgp: number | null;
  confirmationSentTo: string;
  confirmationChannel: ConfirmChannel | null;
  status: 'confirmed';
  dateAr: string;
  timeAr: string;
  hisBookingRef?: string;
  bookingSource: 'native' | 'his_api';
}

export interface BookingPaymentPendingResult {
  bookingId: string;
  paymentReference: string;
  paymentUrl?: string | null;
  status: 'payment_pending';
}

export class SlotTakenError extends Error {
  constructor() {
    super('عذراً، هذا الميعاد تم حجزه للتو. من فضلك اختر ميعاد آخر.');
    this.name = 'SlotTakenError';
  }
}

export class SlotNotFoundError extends Error {
  constructor() {
    super('الميعاد المطلوب غير موجود.');
    this.name = 'SlotNotFoundError';
  }
}

/**
 * Determine booking mode for a tenant.
 * Checks if tenant has active HIS integration.
 */
async function getTenantBookingMode(tenantId: string): Promise<BookingMode> {
  const supabase = createServerClient();

  const { data: integration } = await supabase
    .from('his_integrations')
    .select('id, vendor')
    .eq('tenant_id', tenantId)
    .eq('sync_enabled', true)
    .single();

  if (!integration) return 'native';

  // booking_mode is configured on tenant_config (not his_integrations).
  const { data: config } = await supabase
    .from('tenant_config')
    .select('booking_mode')
    .eq('tenant_id', tenantId)
    .single();

  const mode = (config?.booking_mode as string) ?? 'hybrid';
  if (mode === 'his_integration' || mode === 'hybrid') return mode;
  return 'native';
}

/**
 * Get HIS adapter for a tenant.
 */
async function getAdapterForTenant(tenantId: string) {
  const supabase = createServerClient();

  const { data: integration } = await supabase
    .from('his_integrations')
    .select('*')
    .eq('tenant_id', tenantId)
    .eq('sync_enabled', true)
    .single();

  if (!integration) {
    throw new Error('No active HIS integration for this tenant');
  }

  const credentials = decryptCredentials(
    typeof integration.credentials_encrypted === 'string'
      ? integration.credentials_encrypted
      : JSON.stringify(integration.credentials_encrypted)
  );

  const adapterConfig: HisAdapterConfig = {
    vendor: integration.vendor as HisAdapterConfig['vendor'],
    baseUrl: integration.base_url as string,
    authType: integration.auth_type as HisAdapterConfig['authType'],
    credentials: credentials as HisAdapterConfig['credentials'],
    tenantId,
    fieldMapping: (credentials['field_mapping'] as Record<string, string>) ?? undefined,
  };

  return getAdapter(adapterConfig);
}

/**
 * reserve_slot does not know the clinic. Without it the booking and its payment
 * are on no clinic screen. Kept apart from status changes, so that a refused
 * status cannot lose the clinic too.
 */
async function attachClinic(
  supabase: ReturnType<typeof createServerClient>,
  bookingId: string,
  tenantId: string | null
): Promise<void> {
  if (!tenantId) return;
  const { error } = await supabase.from('bookings').update({ tenant_id: tenantId }).eq('id', bookingId);
  // The patient has the slot by now, so the booking stands.
  if (error) console.error(`[Booking] clinic not saved on ${bookingId}:`, error.message);
}

/**
 * Execute the full booking flow.
 * Determines booking mode and routes accordingly.
 */
export async function createBooking(input: BookingInput): Promise<BookingResult> {
  const supabase = createServerClient();

  // Get session to find patient_id and tenant_id
  const { data: session, error: sessionError } = await supabase
    .from('triage_sessions')
    .select('patient_id, tenant_id')
    .eq('id', input.sessionId)
    .single();

  if (sessionError || !session) {
    throw new Error('الجلسة غير موجودة.');
  }

  // The doctor took this time off after the slot was published.
  if (await slotIdIsBlocked(supabase, input.slotId)) {
    throw new Error('الموعد ده مبقاش متاح، اختار موعد تاني.');
  }

  const tenantId = session.tenant_id as string | null;

  // Determine booking mode
  let bookingMode: BookingMode = 'native';
  if (tenantId) {
    bookingMode = await getTenantBookingMode(tenantId);
  }

  if (bookingMode === 'native') {
    return nativeBooking(input, session.patient_id as string);
  }

  if (bookingMode === 'his_integration') {
    return hisBooking(input, session.patient_id as string, tenantId as string);
  }

  // Hybrid: try HIS first, fall back to native
  try {
    return await hisBooking(input, session.patient_id as string, tenantId as string);
  } catch (err) {
    console.warn('[Booking] HIS booking failed, falling back to native:', err);
    return nativeBooking(input, session.patient_id as string);
  }
}

/**
 * Native booking flow — unchanged from Phase 6.
 */
async function nativeBooking(
  input: BookingInput,
  patientId: string
): Promise<BookingResult> {
  const supabase = createServerClient();

  const clinicId = await clinicOfSlot(supabase, input.slotId);

  // Atomic slot reservation via RPC
  const { data: rpcResult, error: rpcError } = await supabase.rpc('reserve_slot', {
    p_slot_id: input.slotId,
    p_patient_id: patientId,
    p_doctor_id: input.doctorId,
    p_session_id: input.sessionId,
    p_patient_name: input.patientName,
    p_phone_number: input.phoneNumber,
    p_notes: input.notes ?? null,
  });

  if (rpcError) {
    throw new Error(`خطأ في الحجز: ${rpcError.message}`);
  }

  const reservation = Array.isArray(rpcResult) ? rpcResult[0] : rpcResult;
  if (!reservation?.success) {
    const code = reservation?.error_code;
    if (code === 'SLOT_TAKEN') throw new SlotTakenError();
    if (code === 'SLOT_NOT_FOUND') throw new SlotNotFoundError();
    throw new Error('خطأ غير متوقع في الحجز.');
  }

  const bookingId = reservation.booking_id as string;
  await attachClinic(supabase, bookingId, clinicId);
  return finalizeBooking(input, bookingId, 'native');
}

/**
 * Direct clinic booking — a patient picks a slot on a clinic's public page
 * without going through triage. Same atomic reserve_slot RPC, time-off guard
 * and WhatsApp/SMS confirmation as the triage flow; the patient is matched (or
 * created) by phone within the clinic, as the admin booking flow does.
 */
export async function createDirectBooking(input: {
  /** The clinic whose own page or link this is; left out, it is the slot's clinic. */
  tenantId?: string;
  doctorId: string;
  slotId: string;
  patientName: string;
  phoneNumber: string;
  notes?: string;
  /** Set when staff (the doctor or their assistant) took the booking for the
   *  patient; left out when the patient booked on the clinic's public page. */
  bookedBy?: { role: string; userId: string; name: string };
}): Promise<BookingResult> {
  const supabase = createServerClient();

  if (await slotIdIsBlocked(supabase, input.slotId)) {
    throw new Error('الموعد ده مبقاش متاح، اختار موعد تاني.');
  }

  const tenantId = input.tenantId ?? (await clinicOfSlot(supabase, input.slotId));

  const patientLookup = supabase.from('patients').select('id').eq('phone_number', input.phoneNumber);
  const { data: existing } = await (tenantId
    ? patientLookup.eq('tenant_id', tenantId)
    : patientLookup.is('tenant_id', null)
  ).maybeSingle();

  let patientId = existing?.id as string | undefined;
  if (!patientId) {
    const { data: created, error } = await supabase
      .from('patients')
      .insert({ phone_number: input.phoneNumber, name_ar: input.patientName, tenant_id: tenantId })
      .select('id')
      .single();
    if (error || !created) throw new Error('خطأ في تسجيل بيانات المريض.');
    patientId = created.id as string;
  }

  const { data: rpcResult, error: rpcError } = await supabase.rpc('reserve_slot', {
    p_slot_id: input.slotId,
    p_patient_id: patientId,
    p_doctor_id: input.doctorId,
    p_session_id: null,
    p_patient_name: input.patientName,
    p_phone_number: input.phoneNumber,
    p_notes: input.notes ?? null,
  });

  if (rpcError) {
    throw new Error(`خطأ في الحجز: ${rpcError.message}`);
  }

  const reservation = Array.isArray(rpcResult) ? rpcResult[0] : rpcResult;
  if (!reservation?.success) {
    const code = reservation?.error_code;
    if (code === 'SLOT_TAKEN') throw new SlotTakenError();
    if (code === 'SLOT_NOT_FOUND') throw new SlotNotFoundError();
    throw new Error('الموعد ده مبقاش متاح، اختار موعد تاني.');
  }

  const bookingId = reservation.booking_id as string;
  await attachClinic(supabase, bookingId, tenantId);
  if (input.bookedBy) {
    await supabase
      .from('bookings')
      .update({
        booked_by_role: input.bookedBy.role,
        booked_by_user_id: input.bookedBy.userId,
        booked_by_name: input.bookedBy.name,
      })
      .eq('id', bookingId);
  }

  return finalizeBooking(input, bookingId, 'native');
}

/**
 * HIS booking flow — creates booking in external HIS system first,
 * then creates local booking record with HIS reference.
 */
async function hisBooking(
  input: BookingInput,
  patientId: string,
  tenantId: string
): Promise<BookingResult> {
  const supabase = createServerClient();

  // Read before the hospital is asked, so a failure here books nothing there.
  const clinicId = await clinicOfSlot(supabase, input.slotId);

  // Get HIS adapter
  const adapter = await getAdapterForTenant(tenantId);

  // Get HIS slot ID from doctor_availability
  const { data: slot } = await supabase
    .from('doctor_availability')
    .select('his_slot_id')
    .eq('id', input.slotId)
    .single();

  if (!slot?.his_slot_id) {
    throw new Error('Slot has no HIS reference — cannot book via HIS');
  }

  // Get doctor's HIS ID
  const { data: doctor } = await supabase
    .from('doctors')
    .select('his_doctor_id')
    .eq('id', input.doctorId)
    .single();

  if (!doctor?.his_doctor_id) {
    throw new Error('Doctor has no HIS reference — cannot book via HIS');
  }

  // Create booking in HIS
  const hisResult = await adapter.createBooking({
    hisSlotId: slot.his_slot_id as string,
    hisDoctorId: doctor.his_doctor_id as string,
    patientNameAr: input.patientName,
    patientPhone: input.phoneNumber,
    notes: input.notes,
    triajiRef: crypto.randomUUID(),
  });

  if (!hisResult.success) {
    throw new Error(`HIS booking failed: ${hisResult.error ?? 'Unknown error'}`);
  }

  // Now do local reservation (same RPC)
  const { data: rpcResult, error: rpcError } = await supabase.rpc('reserve_slot', {
    p_slot_id: input.slotId,
    p_patient_id: patientId,
    p_doctor_id: input.doctorId,
    p_session_id: input.sessionId,
    p_patient_name: input.patientName,
    p_phone_number: input.phoneNumber,
    p_notes: input.notes ?? null,
  });

  if (rpcError) {
    // HIS booking succeeded but local failed — log but don't lose HIS ref
    console.error('[Booking] HIS succeeded but local reserve failed:', rpcError.message);
    throw new Error(`خطأ في الحجز المحلي: ${rpcError.message}`);
  }

  const reservation = Array.isArray(rpcResult) ? rpcResult[0] : rpcResult;
  if (!reservation?.success) {
    const code = reservation?.error_code;
    if (code === 'SLOT_TAKEN') throw new SlotTakenError();
    if (code === 'SLOT_NOT_FOUND') throw new SlotNotFoundError();
    throw new Error('خطأ غير متوقع في الحجز.');
  }

  const bookingId = reservation.booking_id as string;

  await attachClinic(supabase, bookingId, clinicId);

  // Store HIS booking ref on the booking record
  await supabase
    .from('bookings')
    .update({
      his_booking_ref: hisResult.hisBookingRef,
      booking_source: 'his_api',
    })
    .eq('id', bookingId);

  return finalizeBooking(input, bookingId, 'his_api', hisResult.hisBookingRef);
}

/**
 * Shared finalization: fetch details, send confirmation, update status.
 */
async function finalizeBooking(
  input: Omit<BookingInput, 'sessionId'>,
  bookingId: string,
  source: 'native' | 'his_api',
  hisBookingRef?: string
): Promise<BookingResult> {
  const supabase = createServerClient();

  // Fetch doctor + booking details for confirmation (independent — parallel).
  // patient_id/tenant_id ride along for the chain-registry step below.
  const [{ data: doctor }, { data: booking }] = await Promise.all([
    supabase
      .from('doctors')
      .select('name_ar, title_ar, clinic_address_ar, consultation_fee_egp, specialty_id')
      .eq('id', input.doctorId)
      .single(),
    supabase
      .from('bookings')
      .select(`appointment_datetime, patient_id, tenant_id, ${PLACE_EMBED}`)
      .eq('id', bookingId)
      .single(),
  ]);

  // The clinic this booking is at (its slot's place, migration 095).
  const place = onePlace((booking as Record<string, unknown> | null)?.['doctor_locations']);
  const clinicAddress = placeAddressAr(place, doctor?.clinic_address_ar as string | null);
  const fee = placeFee(place, doctor?.consultation_fee_egp as number | null);

  const { data: specialty } = await supabase
    .from('specialties')
    .select('name_ar')
    .eq('id', doctor?.specialty_id ?? '')
    .single();

  const appointmentDt = new Date(booking?.appointment_datetime as string);
  const dayAr = ARABIC_DAYS[appointmentDt.getDay()] ?? '';
  const dateAr = `${dayAr} ${appointmentDt.getDate()} ${ARABIC_MONTHS[appointmentDt.getMonth()] ?? ''}`;
  const timeAr = formatTimeAr(appointmentDt);

  // Send confirmation — WhatsApp first, SMS fallback
  const templateData: BookingTemplateData = {
    patientName: input.patientName,
    doctorTitle: (doctor?.title_ar as string) ?? '',
    doctorName: (doctor?.name_ar as string) ?? '',
    specialtyName: (specialty?.name_ar as string) ?? '',
    dateAr,
    timeAr,
    clinicAddress: clinicAddress ?? 'غير محدد',
    fee: fee ?? 0,
    mapUrl: mapUrl(place?.lat, place?.lng),
  };

  let confirmationChannel: ConfirmChannel | null = null;

  const whatsappResult = await sendWhatsAppMessage(
    input.phoneNumber,
    bookingConfirmationMessage(templateData)
  );

  if (whatsappResult.success) {
    confirmationChannel = 'whatsapp';
  } else {
    console.warn('[Booking] WhatsApp failed, trying SMS:', whatsappResult.error);
    const smsResult = await sendSMS(
      input.phoneNumber,
      smsConfirmationMessage(templateData)
    );
    confirmationChannel = smsResult.success ? 'sms' : null;
    if (!smsResult.success) {
      console.error('[Booking] SMS also failed:', smsResult.error);
    }
  }

  // Update booking status to confirmed
  await supabase
    .from('bookings')
    .update({
      status: 'confirmed',
      confirmation_sent_at: new Date().toISOString(),
      confirmation_channel: confirmationChannel,
    })
    .eq('id', bookingId);

  // ─── Chain Patient Registry (non-blocking side effect) ──────────────────
  // AMENDMENT: Triggered ONLY on status → 'confirmed'
  {
    const bookingRow = booking;

    if (bookingRow?.tenant_id) {
      getChainForTenant(bookingRow.tenant_id as string)
        .then((chain) => {
          if (chain) {
            return upsertChainPatient(
              chain.chainId,
              bookingRow.patient_id as string,
              bookingRow.tenant_id as string
            );
          }
        })
        .catch((err) => {
          console.warn('[Booking] Chain patient upsert failed (non-blocking):', err);
        });
    }
  }

  return {
    bookingId,
    appointmentDatetime: booking?.appointment_datetime as string,
    doctorNameAr: (doctor?.name_ar as string) ?? '',
    specialtyNameAr: (specialty?.name_ar as string) ?? '',
    clinicAddressAr: clinicAddress,
    consultationFeeEgp: fee,
    confirmationSentTo: maskPhone(input.phoneNumber),
    confirmationChannel,
    status: 'confirmed',
    dateAr,
    timeAr,
    hisBookingRef,
    bookingSource: source,
  };
}

// ─── Payment-Pending Booking Flow ─────────────────────────────────────────────
//
// Creates a booking with status='payment_pending', then initiates a payment
// transaction. The booking is confirmed only after the payment webhook fires.
// No confirmation WhatsApp is sent at this stage.

export async function createBookingPaymentPending(
  input: BookingInput,
): Promise<BookingPaymentPendingResult> {
  const supabase = createServerClient();

  // 1. Get session to find patient_id
  const { data: session, error: sessionError } = await supabase
    .from('triage_sessions')
    .select('patient_id, tenant_id')
    .eq('id', input.sessionId)
    .single();

  if (sessionError || !session) {
    throw new Error('الجلسة غير موجودة.');
  }

  // The doctor took this time off after the slot was published.
  if (await slotIdIsBlocked(supabase, input.slotId)) {
    throw new Error('الموعد ده مبقاش متاح، اختار موعد تاني.');
  }

  const patientId = session.patient_id as string;
  const clinicId = await clinicOfSlot(supabase, input.slotId);

  // 2. Reserve the slot atomically
  const { data: rpcResult, error: rpcError } = await supabase.rpc('reserve_slot', {
    p_slot_id: input.slotId,
    p_patient_id: patientId,
    p_doctor_id: input.doctorId,
    p_session_id: input.sessionId,
    p_patient_name: input.patientName,
    p_phone_number: input.phoneNumber,
    p_notes: input.notes ?? null,
  });

  if (rpcError) {
    throw new Error(`خطأ في الحجز: ${rpcError.message}`);
  }

  const reservation = Array.isArray(rpcResult) ? rpcResult[0] : rpcResult;
  if (!reservation?.success) {
    const code = reservation?.error_code;
    if (code === 'SLOT_TAKEN') throw new SlotTakenError();
    if (code === 'SLOT_NOT_FOUND') throw new SlotNotFoundError();
    throw new Error('خطأ غير متوقع في الحجز.');
  }

  const bookingId = reservation.booking_id as string;

  await attachClinic(supabase, bookingId, clinicId);

  // 3. Set booking status to payment_pending (not confirmed yet)
  await supabase
    .from('bookings')
    .update({ status: 'payment_pending' })
    .eq('id', bookingId);

  // 4. Fee: the booked clinic's visit price, else the doctor's
  const [{ data: doctor }, { data: bookedRow }] = await Promise.all([
    supabase.from('doctors').select('consultation_fee_egp').eq('id', input.doctorId).single(),
    supabase.from('bookings').select(PLACE_EMBED).eq('id', bookingId).maybeSingle(),
  ]);

  const fee =
    placeFee(
      onePlace((bookedRow as Record<string, unknown> | null)?.['doctor_locations']),
      doctor?.consultation_fee_egp as number | null
    ) ?? 0;
  const tenantId = clinicId ?? (session.tenant_id as string);

  // 5. Determine preferred payment provider from tenant config
  const { data: tenantConfig } = await supabase
    .from('tenant_config')
    .select('accepts_online_payment, payment_providers')
    .eq('tenant_id', tenantId)
    .single();

  // Pick the first enabled provider we offer, defaulting to fawry.
  // tenant_config.payment_providers may still name one we do not offer.
  const enabled = (tenantConfig?.payment_providers ?? []) as PaymentProvider[];
  const provider = enabled.find((p) => OFFERED_PAYMENT_PROVIDERS.includes(p)) ?? 'fawry';

  // 6. Initiate payment transaction in-process (shared with /api/payments/initiate)
  const payment = await initiatePayment({
    payableType: 'booking',
    payableId: bookingId,
    provider,
    amountEgp: fee,
  });

  if (!payment.ok) {
    // Payment initiation failed — still return booking but without payment
    console.error('[createBookingPaymentPending] Payment initiation failed:', payment.error);
    // Revert to confirmed status so booking is not stuck
    await supabase
      .from('bookings')
      .update({ status: 'confirmed' })
      .eq('id', bookingId);

    return {
      bookingId,
      paymentReference: '',
      status: 'payment_pending',
    };
  }

  return {
    bookingId,
    paymentReference: payment.reference,
    paymentUrl: payment.paymentUrl,
    status: 'payment_pending',
  };
}
