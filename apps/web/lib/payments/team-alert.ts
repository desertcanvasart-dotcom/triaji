/**
 * Tells the DoctorTrio team that a patient paid but has no appointment.
 *
 * It goes to the team and not to the clinic: a booking made with online payment carries no
 * facility (reserve_slot does not set tenant_id), so clinic screens do not list it. The
 * Bookings page of the admin panel marks these too.
 */

import { sendEmail } from '@triaji/shared/lib/email/client';
import { CONTACT_EMAIL } from '@/lib/contact/message';

/** What migration 108 answers, in words. Anything else is a technical error. */
const WHY: Record<string, string> = {
  SLOT_TAKEN: 'another patient has the slot now',
  SLOT_PAST: 'the appointment time has passed',
  DOCTOR_OFF: 'the doctor is off at that time',
  NO_SLOT: 'the booking has no slot to check',
  OTHER_REASON: 'the patient, clinic or doctor had cancelled it',
  NOT_FOUND: 'the booking no longer exists',
};

export async function alertTeamPaidButNotConfirmed(data: {
  reference: string;
  bookingId: string;
  amount: number;
  why: string;
}): Promise<void> {
  // No patient details: the team looks those up in the admin panel.
  const lines = [
    'A patient paid online, but the appointment is not confirmed.',
    `Payment: ${data.reference}`,
    `Amount: EGP ${data.amount.toFixed(2)}`,
    `Booking: ${data.bookingId}`,
    `Why: ${WHY[data.why] ?? 'the booking could not be checked (see the server log)'}`,
    'Please contact the patient. Nothing has been refunded.',
  ];
  try {
    const result = await sendEmail({
      to: CONTACT_EMAIL,
      subject: `Paid but not confirmed: ${data.reference}`,
      text: lines.join('\n'),
      html: lines.map((line) => `<p>${line}</p>`).join('\n'),
      timeoutMs: 10_000,
    });
    if (!result.success) console.error(`[payments] team email failed for ${data.reference}`);
  } catch {
    console.error(`[payments] team email failed for ${data.reference}`);
  }
}
