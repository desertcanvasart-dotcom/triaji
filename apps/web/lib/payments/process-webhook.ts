/**
 * Shared Payment Webhook Processor
 * Called by all provider webhooks (Fawry, Paymob, Vodafone Cash) after signature verification.
 * Handles idempotent completion, payable updates, and patient notifications.
 */

import { createServerClient } from '@triaji/shared/supabase';
import { PLACE_EMBED, mapUrl, onePlace, placeAddressAr, placeFee } from '@/lib/booking/place';
import { sendPaidButNotConfirmed, sendPaymentReceipt } from './notifications';
import { alertTeamPaidButNotConfirmed } from './team-alert';
import { sendWhatsAppMessage } from '@/lib/whatsapp/client';
import { bookingConfirmationMessage, type BookingTemplateData } from '@/lib/whatsapp/templates';
import type { Lang } from '@triaji/shared/i18n/strings';
import { getChainForTenant, upsertChainPatient } from '@/lib/chain/patient-recognition';

// ─── Types ─────────────────────────────────────────────────────────────────────

type Supabase = ReturnType<typeof createServerClient>;

interface ProviderDetails {
  providerOrderId: string;
  paymentMethod: string;
  paidAt: Date;
  webhookPayload: Record<string, unknown>;
  /**
   * For providers that do not sign our reference: the signed order id and amount, which
   * must be those of the payment the reference names. Otherwise nothing is marked paid.
   */
  mustMatch?: { providerOrderId: string; amountEgp: number };
}

interface ProcessResult {
  success: boolean;
  error?: string;
}

// ─── Payable Updaters ──────────────────────────────────────────────────────────

/**
 * Confirm the booking that was paid for.
 *
 * 'unconfirmed': the money is in but there is no appointment, because the booking was
 * cancelled first and its slot could not be taken back. 'failed': the database did not
 * answer, so nothing is known about the appointment.
 */
async function settleBooking(
  supabase: Supabase,
  bookingId: string,
): Promise<{ result: 'confirmed' | 'unchanged' } | { result: 'unconfirmed' | 'failed'; why: string }> {
  const { data: confirmed, error } = await supabase
    .from('bookings')
    .update({ status: 'confirmed' })
    .eq('id', bookingId)
    .in('status', ['pending', 'confirmed'])
    .select('id');
  if (error) return { result: 'failed', why: error.message };
  if (confirmed && confirmed.length > 0) return { result: 'confirmed' };

  // Cancelled, or the visit is already over. Only the database can take the slot back
  // without another patient getting it at the same moment (migration 104).
  const { data: outcome, error: retakeError } = await supabase.rpc('retake_expired_booking', {
    p_booking_id: bookingId,
  });
  if (retakeError) {
    const { data: now } = await supabase.from('bookings').select('status').eq('id', bookingId).maybeSingle();
    return { result: now?.status === 'cancelled' ? 'unconfirmed' : 'failed', why: retakeError.message };
  }
  if (outcome === 'RESTORED') return { result: 'confirmed' };
  if (outcome === 'NOT_CANCELLED') return { result: 'unchanged' };
  return { result: 'unconfirmed', why: String(outcome) };
}

async function sendBookingConfirmation(supabase: Supabase, bookingId: string, patientPhone: string) {
  // Patient name, doctor name/specialty, fee and the formatted date/time are not
  // `bookings` columns — they come from the embedded patients/doctors/tenants rows
  // (specialty via doctors→specialties) and from formatting appointment_datetime here.
  const { data: booking, error } = await supabase
    .from('bookings')
    .select(`
      id, appointment_datetime, patient_id, tenant_id,
      patients:patient_id ( name_ar ),
      doctors:doctor_id (
        name_ar, name_en, title_ar, consultation_fee_egp,
        specialties:specialty_id ( name_ar, name_en )
      ),
      tenants:tenant_id (
        id, name_ar, name_en, address_ar
      ),
      ${PLACE_EMBED}
    `)
    .eq('id', bookingId)
    .single();

  if (error || !booking) {
    console.error('[processWebhook] Failed to read booking:', error?.message);
    return;
  }

  // Send booking confirmation WhatsApp
  try {
    const patient = booking.patients as unknown as { name_ar?: string } | null;
    const doctor = booking.doctors as unknown as
      | { name_ar?: string; title_ar?: string; consultation_fee_egp?: number; specialties?: { name_ar?: string } | { name_ar?: string }[] }
      | null;
    const tenant = booking.tenants as unknown as Record<string, string> | null;
    // The booked clinic (migration 095). Before, a doctor with no facility
    // got no confirmation at all, since the address came from the facility.
    const place = onePlace((booking as Record<string, unknown>)['doctor_locations']);
    if (doctor) {
      const specialty = Array.isArray(doctor.specialties) ? doctor.specialties[0] : doctor.specialties;
      const appt = booking.appointment_datetime ? new Date(booking.appointment_datetime as string) : null;
      const dateAr = appt
        ? appt.toLocaleDateString('ar-EG', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })
        : '';
      const timeAr = appt
        ? appt.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })
        : '';
      const templateData: BookingTemplateData = {
        patientName: patient?.name_ar ?? '',
        doctorTitle: doctor.title_ar ?? '',
        doctorName: doctor.name_ar ?? '',
        specialtyName: specialty?.name_ar ?? '',
        dateAr,
        timeAr,
        clinicAddress: placeAddressAr(place, tenant?.address_ar ?? null) ?? '',
        fee: placeFee(place, doctor.consultation_fee_egp ?? null) ?? 0,
        mapUrl: mapUrl(place?.lat, place?.lng),
      };
      await sendWhatsAppMessage(patientPhone, bookingConfirmationMessage(templateData));
    }
  } catch (err) {
    console.error('[processWebhook] Failed to send booking confirmation WhatsApp:', err);
  }

  // Chain patient registry — non-blocking side effect on status → 'confirmed'
  try {
    const tenantId = (booking as Record<string, unknown>).tenant_id as string | undefined
      ?? (booking.tenants as unknown as { id?: string })?.id;
    const patientId = (booking as Record<string, unknown>).patient_id as string | undefined;

    if (tenantId && patientId) {
      getChainForTenant(tenantId)
        .then((chain) => {
          if (chain) {
            return upsertChainPatient(chain.chainId, patientId, tenantId);
          }
        })
        .catch((e) => {
          console.warn('[processWebhook] Chain patient upsert failed (non-blocking):', e);
        });
    }
  } catch {
    // Non-blocking — never fail the webhook
  }
}

async function updateClinicInvoice(
  supabase: Supabase,
  payableId: string,
  providerName: string,
) {
  const { error } = await supabase
    .from('clinic_invoices')
    .update({
      status: 'paid',
      payment_method: providerName,
      paid_at: new Date().toISOString(),
    })
    .eq('id', payableId);

  if (error) {
    console.error('[processWebhook] Failed to update clinic_invoice:', error.message);
  }
}

async function updatePharmacyInvoice(
  supabase: Supabase,
  payableId: string,
) {
  const { error } = await supabase
    .from('pharmacy_invoices')
    .update({
      status: 'paid',
      paid_at: new Date().toISOString(),
    })
    .eq('id', payableId);

  if (error) {
    console.error('[processWebhook] Failed to update pharmacy_invoice:', error.message);
  }
}

async function updateLabInvoice(
  _supabase: Supabase,
  _payableId: string,
) {
  // lab_order_routing has no payment_status/paid_at columns — the authoritative
  // record of payment is the payment_transactions row (already marked completed by
  // the caller). Nothing to mirror onto the routing record.
}

async function updateInsuranceCopay(
  supabase: Supabase,
  payableId: string,
) {
  // insurance_claims has no copay_paid/copay_paid_at columns; record the
  // copay payment timestamp via the real paid_at column instead.
  const { error } = await supabase
    .from('insurance_claims')
    .update({
      paid_at: new Date().toISOString(),
    })
    .eq('id', payableId);

  if (error) {
    console.error('[processWebhook] Failed to update insurance_claim copay:', error.message);
  }
}

/** Anything else has been paid already. */
const UNPAID_STATUSES = ['pending', 'processing', 'failed', 'expired'];

// ─── Main Processor ────────────────────────────────────────────────────────────

export async function processPaymentCompletion(
  triaji_reference: string,
  providerDetails: ProviderDetails,
): Promise<ProcessResult> {
  const supabase = createServerClient();

  // 1. Find payment_transactions by triaji_reference
  const { data: txn, error: findError } = await supabase
    .from('payment_transactions')
    .select('*')
    .eq('triaji_reference', triaji_reference)
    .single();

  if (findError || !txn) {
    console.error('[processWebhook] Transaction not found:', triaji_reference);
    return { success: false, error: 'Transaction not found' };
  }

  // 2. Idempotent — if already completed (or refunded since), return success
  if (!UNPAID_STATUSES.includes(txn.status)) {
    return { success: true };
  }

  const { mustMatch } = providerDetails;
  if (
    mustMatch &&
    (mustMatch.providerOrderId !== txn.provider_order_id ||
      !(mustMatch.amountEgp >= Number(txn.amount_egp)))
  ) {
    console.error('[processWebhook] Order or amount does not match:', triaji_reference);
    return { success: false, error: 'Payment does not match' };
  }

  // 3. Update payment_transactions
  const { data: updated, error: updateError } = await supabase
    .from('payment_transactions')
    .update({
      status: 'completed',
      completed_at: providerDetails.paidAt.toISOString(),
      provider_order_id: providerDetails.providerOrderId,
      payment_method_detail: providerDetails.paymentMethod,
      webhook_received_at: new Date().toISOString(),
      webhook_payload: providerDetails.webhookPayload,
    })
    .eq('id', txn.id)
    .in('status', UNPAID_STATUSES)
    .select('id');

  if (updateError) {
    console.error('[processWebhook] Failed to update transaction:', updateError.message);
    return { success: false, error: updateError.message };
  }
  // The same confirmation sent twice at once: the other one is handling it.
  if (!updated || updated.length === 0) return { success: true };

  // 4. Look up patient for phone + language preference
  const { data: patient } = await supabase
    .from('patients')
    .select('phone_number, patient_profiles(preferred_language)')
    .eq('id', txn.patient_id)
    .single();

  const patientPhone = patient?.phone_number ?? '';
  const lang: Lang =
    ((patient?.patient_profiles as { preferred_language: string | null }[] | null)?.[0]
      ?.preferred_language as Lang) ?? 'ar';

  // 5. Update the payable based on payable_type
  switch (txn.payable_type) {
    case 'booking': {
      const settled = await settleBooking(supabase, txn.payable_id);
      if (settled.result === 'confirmed') {
        await sendBookingConfirmation(supabase, txn.payable_id, patientPhone);
      }
      if (settled.result === 'unconfirmed' || settled.result === 'failed') {
        console.error(`[processWebhook] ${triaji_reference} paid, booking not confirmed: ${settled.why}`);
        const paid = { reference: triaji_reference, amount: Number(txn.amount_egp) };
        await alertTeamPaidButNotConfirmed({ ...paid, bookingId: txn.payable_id, why: settled.why });
        // Instead of the receipt, which would read as if the appointment went through.
        if (settled.result === 'unconfirmed') {
          if (patientPhone) await sendPaidButNotConfirmed(patientPhone, lang, paid);
          return { success: true };
        }
      }
      break;
    }
    case 'clinic_invoice':
      await updateClinicInvoice(supabase, txn.payable_id, txn.provider);
      break;
    case 'pharmacy_invoice':
      await updatePharmacyInvoice(supabase, txn.payable_id);
      break;
    case 'lab_invoice':
      await updateLabInvoice(supabase, txn.payable_id);
      break;
    case 'insurance_copay':
      await updateInsuranceCopay(supabase, txn.payable_id);
      break;
  }

  // 6. Send receipt WhatsApp to patient
  if (patientPhone) {
    try {
      // Build description from payable type
      const descriptions: Record<string, { ar: string; en: string }> = {
        booking: { ar: 'حجز موعد', en: 'Appointment booking' },
        clinic_invoice: { ar: 'فاتورة عيادة', en: 'Clinic invoice' },
        pharmacy_invoice: { ar: 'فاتورة صيدلية', en: 'Pharmacy invoice' },
        lab_invoice: { ar: 'فاتورة تحاليل', en: 'Lab invoice' },
        insurance_copay: { ar: 'مشاركة تأمين', en: 'Insurance copay' },
      };

      const desc = descriptions[txn.payable_type] ?? { ar: 'دفع', en: 'Payment' };
      const providerNames: Record<string, string> = {
        fawry: 'Fawry',
        paymob: 'Card',
        vodafone_cash: 'Vodafone Cash',
      };

      await sendPaymentReceipt(patientPhone, lang, {
        description: desc[lang],
        amount: Number(txn.amount_egp),
        method: providerNames[txn.provider] ?? txn.provider,
        reference: triaji_reference,
        date: providerDetails.paidAt,
      });
    } catch (err) {
      console.error('[processWebhook] Failed to send receipt:', err);
      // Don't fail the webhook for notification errors
    }
  }

  return { success: true };
}
