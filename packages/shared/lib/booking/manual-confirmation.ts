import { sendWhatsAppMessage } from '../whatsapp/client';
import { sendSMS } from '../sms/client';

/**
 * Confirmation for an appointment that staff booked on the patient's behalf
 * (clinic reception in the admin panel). The patient never saw a booking
 * screen, so this message is the only record they get.
 *
 * WhatsApp first, SMS as the fallback — the same order the online booking flow
 * uses. Never throws: a messaging outage must not undo a booking.
 */

const ARABIC_DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'] as const;
const ARABIC_MONTHS = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
] as const;

export interface ManualBookingConfirmation {
  phone: string;
  patientName: string;
  doctorTitle?: string | null;
  doctorName: string;
  /** The slot's stored timestamp. Slots are a floating clinic-local wall clock
   *  written as naive-Z, so the UTC parts ARE the clinic's date and time. */
  appointmentIso: string;
  clinicName?: string | null;
  clinicAddress?: string | null;
}

/** "السبت 3 يناير" + "5:30 مساءً", read from the UTC parts (see above). */
export function formatAppointmentAr(appointmentIso: string): { dateAr: string; timeAr: string } {
  const d = new Date(appointmentIso);
  const dateAr = `${ARABIC_DAYS[d.getUTCDay()] ?? ''} ${d.getUTCDate()} ${ARABIC_MONTHS[d.getUTCMonth()] ?? ''}`;

  const hours = d.getUTCHours();
  const minutes = d.getUTCMinutes();
  const displayHour = hours % 12 === 0 ? 12 : hours % 12;
  const timeAr = `${displayHour}:${String(minutes).padStart(2, '0')} ${hours >= 12 ? 'مساءً' : 'صباحاً'}`;

  return { dateAr, timeAr };
}

export async function sendManualBookingConfirmation(
  data: ManualBookingConfirmation
): Promise<{ channel: 'whatsapp' | 'sms' | null }> {
  const { dateAr, timeAr } = formatAppointmentAr(data.appointmentIso);
  const doctor = `${data.doctorTitle ?? 'د.'} ${data.doctorName}`.trim();
  const place = [data.clinicName, data.clinicAddress].filter(Boolean).join(' — ');

  const whatsapp =
    `مرحباً ${data.patientName}،\n\n` +
    `تم حجز موعدك ✅\n\n` +
    `👨‍⚕️ الدكتور: ${doctor}\n` +
    `📅 التاريخ: ${dateAr}\n` +
    `⏰ الوقت: ${timeAr}\n` +
    (place ? `📍 المكان: ${place}\n` : '') +
    `\nللإلغاء أو تغيير الموعد، تواصل مع العيادة.\n\n` +
    `دكتور تريو 🏥`;

  try {
    const wa = await sendWhatsAppMessage(data.phone, whatsapp);
    if (wa.success) return { channel: 'whatsapp' };
  } catch (err) {
    console.warn('[manual-booking] WhatsApp confirmation threw:', err);
  }

  const sms =
    `دكتور تريو: تم حجز موعدك مع ${doctor}\n` +
    `${dateAr} الساعة ${timeAr}` +
    (place ? `\n${place}` : '');

  try {
    const result = await sendSMS(data.phone, sms);
    if (result.success) return { channel: 'sms' };
  } catch (err) {
    console.warn('[manual-booking] SMS confirmation threw:', err);
  }

  return { channel: null };
}
