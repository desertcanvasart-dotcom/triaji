import { sendWhatsAppMessage } from '../whatsapp/client';

/**
 * Notify the patient that they have been registered in the queue.
 * Arabic message: "You are #X, estimated wait Y minutes"
 */
export async function sendQueueRegisteredNotification(
  phone: string,
  queueNumber: number,
  estimatedWaitMinutes: number
) {
  const message =
    `مرحباً، تم تسجيلك في قائمة الانتظار ✅\n\n` +
    `رقمك في الطابور: #${queueNumber}\n` +
    `الوقت المتوقع للانتظار: ${estimatedWaitMinutes} دقيقة\n\n` +
    `سنرسل لك إشعار عندما يقترب دورك.\n` +
    `دكتور تريو 🏥`;

  return sendWhatsAppMessage(phone, message);
}

/**
 * Notify the patient that they are almost next in the queue.
 * Arabic message: "You are almost next"
 */
export async function sendAlmostNextNotification(phone: string) {
  const message =
    `تنبيه — دورك قريب جداً! ⏰\n\n` +
    `يرجى التوجه إلى منطقة الانتظار والاستعداد.\n\n` +
    `دكتور تريو 🏥`;

  return sendWhatsAppMessage(phone, message);
}

/**
 * Notify the patient that they have been called to proceed.
 * Arabic message: "Please proceed to room X"
 */
export async function sendCalledNotification(
  phone: string,
  roomName: string
) {
  const message =
    `دورك الآن! 🔔\n\n` +
    `يرجى التوجه إلى: ${roomName}\n\n` +
    `دكتور تريو 🏥`;

  return sendWhatsAppMessage(phone, message);
}

/**
 * Whether WhatsApp can really deliver. Without credentials the client only
 * logs the message and reports success, so screens that tell staff "the
 * patient was notified" must check this first.
 */
export function queueMessagingConfigured(): boolean {
  return !!(process.env.WHATSAPP_API_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
}

/**
 * A note from the clinic to a patient who is waiting or expected today
 * (the doctor is running late, the clinic closes early, ...).
 */
export async function sendQueueAnnouncement(phone: string, text: string, doctorName?: string | null) {
  const from = doctorName ? `رسالة من عيادة ${doctorName} 📢` : `رسالة من العيادة 📢`;
  const message = `${from}\n\n${text}\n\nدكتور تريو 🏥`;
  return sendWhatsAppMessage(phone, message);
}
