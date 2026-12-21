import type { SupabaseClient } from '@supabase/supabase-js';
import { normalizePatientPhone } from '@triaji/shared/constants/phone';
import { sendWhatsAppMessage } from '@/lib/whatsapp/client';
import { sendMessageFromDoctor } from '@/lib/notifications/push';
import { SITE_ORIGIN } from '@/lib/seo';

/**
 * Doctor–patient messages (migration 090), shared by the doctor routes
 * (app/api/doctor/messages) and the patient routes (app/api/patient/messages).
 *
 * A conversation is between one doctor's practice and one phone number. Who
 * may start one: a patient who has booked with the doctor in the last year (or
 * has an upcoming booking), or who the doctor follows (gp_relationships).
 */

export type Sender = 'doctor' | 'assistant' | 'patient';

export interface ThreadRow {
  id: string;
  doctor_id: string;
  patient_phone: string;
  patient_id: string | null;
  patient_name: string | null;
  status: 'open' | 'closed';
  started_by: 'doctor' | 'patient';
  last_message_at: string | null;
  last_message_preview: string | null;
  last_sender: Sender | null;
  doctor_unread: number;
  patient_unread: number;
  doctor_read_at: string | null;
  patient_read_at: string | null;
  patient_notified_at: string | null;
  created_at: string;
}

export interface MessageRow {
  id: string;
  thread_id: string;
  sender: Sender;
  sender_name: string | null;
  body: string;
  created_at: string;
}

export const MAX_BODY = 2000;
/** Messages per page when a conversation is opened. */
export const PAGE = 200;
/** How far back a booking still lets the two sides talk. */
export const ELIGIBLE_DAYS = 365;
/** A patient gets at most one "new message" WhatsApp per conversation in this window. */
const NOTIFY_EVERY_MS = 30 * 60 * 1000;
/** Per 10 minutes, per phone. */
export const PATIENT_SEND_LIMIT = 30;

export const MSG_T = {
  unauthorized: { ar: 'سجّل دخولك الأول', en: 'Please sign in' },
  noProfile: { ar: 'حسابك لسه مش مربوط بملف طبيب', en: 'Your account is not linked to a doctor profile yet' },
  body: { ar: 'اكتب رسالة (لحد ٢٠٠٠ حرف)', en: 'Write a message (up to 2,000 characters)' },
  notFound: { ar: 'المحادثة دي مش موجودة', en: 'Conversation not found' },
  notEligible: {
    ar: 'مينفعش تبدأ محادثة هنا. المراسلة متاحة بعد حجز مع الدكتور.',
    en: 'You can’t start a conversation here. Messaging opens after a booking with this doctor.',
  },
  notPatient: { ar: 'المريض ده مش من مرضاك', en: 'This patient is not one of yours' },
  chatOff: {
    ar: 'الدكتور قفل الرسايل دلوقتي. لو محتاج حاجة احجز معاد أو كلّم العيادة.',
    en: 'The doctor has turned messages off. Book a visit or call the clinic if you need anything.',
  },
  chatExpired: {
    ar: 'فترة المراسلة بعد آخر زيارة خلصت. احجز معاد جديد عشان تقدر تراسل الدكتور تاني.',
    en: 'The messaging period after your last visit has ended. Book a new visit to message the doctor again.',
  },
  closed: {
    ar: 'الدكتور قفل المحادثة دي. لو محتاج حاجة احجز معاد أو كلّم العيادة.',
    en: 'The doctor closed this conversation. Book a visit or call the clinic if you need anything.',
  },
  tooMany: { ar: 'رسايل كتير ورا بعض. استنى شوية.', en: 'Too many messages in a row. Please wait a little.' },
  notReady: { ar: 'خدمة الرسائل مش متفعّلة لسه', en: 'Messaging is not set up yet' },
  failed: { ar: 'حصل خطأ، حاول تاني', en: 'Something went wrong, please try again' },
} as const;

export type Locale = 'ar' | 'en';

/** True when the query failed only because migration 090 is not applied yet. */
export const messagesTableMissing = (error: { code?: string; message?: string } | null): boolean =>
  !!error && (error.code === '42P01' || error.code === 'PGRST205' || /doctor_patient_(threads|messages)/.test(error.message ?? ''));

export function parseBody(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const body = raw.replace(/\r\n/g, '\n').replace(/\n{4,}/g, '\n\n\n').trim();
  return body.length >= 1 && body.length <= MAX_BODY ? body : null;
}

export const isUuid = (v: unknown): v is string =>
  typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

function sinceIso(): string {
  return new Date(Date.now() - ELIGIBLE_DAYS * 86_400_000).toISOString();
}

/** Post through the RPC so the unread counters move with the message. */
export async function postMessage(
  supabase: SupabaseClient,
  threadId: string,
  sender: Sender,
  senderName: string | null,
  body: string
): Promise<{ message: MessageRow } | { error: 'closed' | 'not_found' | 'failed' }> {
  const { data, error } = await supabase.rpc('post_thread_message', {
    p_thread_id: threadId,
    p_sender: sender,
    p_sender_name: senderName,
    p_body: body,
  });
  if (error) {
    if (/thread_closed/.test(error.message)) return { error: 'closed' };
    if (/thread_not_found/.test(error.message)) return { error: 'not_found' };
    console.error('[messages] post failed:', error.message);
    return { error: 'failed' };
  }
  return { message: data as MessageRow };
}

// ─── Who may talk to whom ───────────────────────────────────────────────────

export interface Contact {
  patient_id: string;
  name: string | null;
  phone: string;
  last_visit: string | null;
  followed: boolean;
}

/**
 * The doctor's patients who may be messaged: booked in the last year or
 * upcoming (any status), or followed. One entry per phone number.
 */
export async function doctorContacts(supabase: SupabaseClient, doctorId: string): Promise<Contact[]> {
  const [bookingsRes, gpRes] = await Promise.all([
    supabase
      .from('bookings')
      .select('patient_id, appointment_datetime, patients(name_ar, phone_number)')
      .eq('doctor_id', doctorId)
      .gte('appointment_datetime', sinceIso())
      .order('appointment_datetime', { ascending: false })
      .limit(2000),
    supabase
      .from('gp_relationships')
      .select('patient_id, patients(name_ar, phone_number)')
      .eq('doctor_id', doctorId)
      .eq('status', 'active')
      .limit(2000),
  ]);

  type P = { name_ar: string | null; phone_number: string | null };
  const one = (v: P | P[] | null): P | null => (Array.isArray(v) ? (v[0] ?? null) : v);
  const byPhone = new Map<string, Contact>();

  for (const b of bookingsRes.data ?? []) {
    const p = one(b.patients as P | P[] | null);
    const phone = normalizePatientPhone(p?.phone_number);
    if (!phone) continue;
    const existing = byPhone.get(phone);
    if (!existing) {
      byPhone.set(phone, {
        patient_id: b.patient_id as string,
        name: p?.name_ar ?? null,
        phone,
        last_visit: (b.appointment_datetime as string).slice(0, 10),
        followed: false,
      });
    }
  }
  for (const g of gpRes.data ?? []) {
    const p = one(g.patients as P | P[] | null);
    const phone = normalizePatientPhone(p?.phone_number);
    if (!phone) continue;
    const existing = byPhone.get(phone);
    if (existing) existing.followed = true;
    else byPhone.set(phone, { patient_id: g.patient_id as string, name: p?.name_ar ?? null, phone, last_visit: null, followed: true });
  }
  return [...byPhone.values()];
}

/** The contact behind one patient row, if the doctor may message them. */
export async function doctorContactFor(
  supabase: SupabaseClient,
  doctorId: string,
  patientId: string
): Promise<Contact | null> {
  const { data: patient } = await supabase.from('patients').select('id, name_ar, phone_number').eq('id', patientId).maybeSingle();
  const phone = normalizePatientPhone(patient?.phone_number);
  if (!patient || !phone) return null;

  // Every row under that phone counts: a booking made for a child or at a clinic.
  const { data: rows } = await supabase.from('patients').select('id').eq('phone_number', patient.phone_number as string);
  const ids = (rows ?? []).map((r) => r.id as string);
  const [booked, followed] = await Promise.all([
    supabase
      .from('bookings')
      .select('id', { count: 'exact', head: true })
      .eq('doctor_id', doctorId)
      .in('patient_id', ids)
      .gte('appointment_datetime', sinceIso()),
    supabase
      .from('gp_relationships')
      .select('id', { count: 'exact', head: true })
      .eq('doctor_id', doctorId)
      .in('patient_id', ids)
      .eq('status', 'active'),
  ]);
  if (!booked.count && !followed.count) return null;
  return { patient_id: patient.id as string, name: (patient.name_ar as string | null) ?? null, phone, last_visit: null, followed: !!followed.count };
}

export interface EligibleDoctor {
  doctor_id: string;
  name_ar: string | null;
  name_en: string | null;
  title_ar: string | null;
}

/** The doctors a signed-in patient (by phone) may start a conversation with. */
export async function patientDoctors(supabase: SupabaseClient, phone: string, patientId: string): Promise<EligibleDoctor[]> {
  const ids = await patientIdsFor(supabase, phone, patientId);
  const [bookingsRes, gpRes] = await Promise.all([
    supabase
      .from('bookings')
      .select('doctor_id, appointment_datetime')
      .in('patient_id', ids)
      .gte('appointment_datetime', sinceIso())
      .limit(500),
    supabase.from('gp_relationships').select('doctor_id').in('patient_id', ids).eq('status', 'active').limit(100),
  ]);
  // Latest booking per doctor, then each doctor's own chat settings decide.
  const lastBooking = new Map<string, string>();
  for (const b of bookingsRes.data ?? []) {
    const id = b.doctor_id as string;
    const at = b.appointment_datetime as string;
    if (id && at && (!lastBooking.has(id) || at > lastBooking.get(id)!)) lastBooking.set(id, at);
  }
  const gpIds = new Set((gpRes.data ?? []).map((r) => r.doctor_id as string).filter(Boolean));
  const candidates = [...new Set([...lastBooking.keys(), ...gpIds])];
  if (candidates.length === 0) return [];
  const settings = await chatSettings(supabase, candidates);
  const now = Date.now();
  const doctorIds = candidates.filter((id) => {
    const s = settings.get(id) ?? DEFAULT_CHAT;
    if (!s.enabled) return false;
    if (gpIds.has(id)) return true;
    const at = lastBooking.get(id);
    return !!at && Date.parse(at) >= now - s.days * 86_400_000;
  });
  if (doctorIds.length === 0) return [];
  const { data: doctors } = await supabase.from('doctors').select('id, name_ar, name_en, title_ar').in('id', doctorIds);
  return (doctors ?? []).map((d) => ({
    doctor_id: d.id as string,
    name_ar: (d.name_ar as string | null) ?? null,
    name_en: (d.name_en as string | null) ?? null,
    title_ar: (d.title_ar as string | null) ?? null,
  }));
}

// ─── Doctor chat settings (migration 091) ───────────────────────────────────

export interface ChatSettings {
  enabled: boolean;
  /** Days after the patient's last booking during which they may still write. */
  days: number;
}

export const DEFAULT_CHAT: ChatSettings = { enabled: true, days: ELIGIBLE_DAYS };
/** The choices offered on the Messages page. */
export const CHAT_DAY_CHOICES = [7, 14, 30, 60, 90, 180, 365] as const;

export function cleanChatDays(v: unknown): number | null {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n >= 1 && n <= 365 ? n : null;
}

/** Settings per doctor; doctors not found (or before migration 091) get the defaults. */
export async function chatSettings(supabase: SupabaseClient, doctorIds: string[]): Promise<Map<string, ChatSettings>> {
  const out = new Map<string, ChatSettings>(doctorIds.map((id) => [id, { ...DEFAULT_CHAT }]));
  if (doctorIds.length === 0) return out;
  const { data, error } = await supabase
    .from('doctors')
    .select('id, chat_enabled, chat_days_after_visit')
    .in('id', doctorIds);
  if (error) return out; // columns not there yet: keep today's behaviour
  for (const d of data ?? []) {
    out.set(d.id as string, {
      enabled: d.chat_enabled !== false,
      days: cleanChatDays(d.chat_days_after_visit) ?? ELIGIBLE_DAYS,
    });
  }
  return out;
}

/** The patient's own rows under this phone (account, per clinic, children). */
async function patientIdsFor(supabase: SupabaseClient, phone: string, patientId: string): Promise<string[]> {
  const { data: rows } = await supabase.from('patients').select('id').eq('phone_number', phone);
  return [...new Set([patientId, ...(rows ?? []).map((r) => r.id as string)])];
}

/**
 * May this patient write to this doctor now? 'off' when the doctor turned chat
 * off; 'expired' when their last booking is older than the doctor's window and
 * the doctor is not their active family doctor.
 */
export async function patientMayWrite(
  supabase: SupabaseClient,
  doctorId: string,
  phone: string,
  patientId: string
): Promise<'ok' | 'off' | 'expired'> {
  const settings = (await chatSettings(supabase, [doctorId])).get(doctorId) ?? DEFAULT_CHAT;
  if (!settings.enabled) return 'off';
  const ids = await patientIdsFor(supabase, phone, patientId);
  const since = new Date(Date.now() - settings.days * 86_400_000).toISOString();
  const [booked, gp] = await Promise.all([
    supabase
      .from('bookings')
      .select('id', { count: 'exact', head: true })
      .eq('doctor_id', doctorId)
      .in('patient_id', ids)
      .gte('appointment_datetime', since),
    supabase
      .from('gp_relationships')
      .select('id', { count: 'exact', head: true })
      .eq('doctor_id', doctorId)
      .in('patient_id', ids)
      .eq('status', 'active'),
  ]);
  return booked.count || gp.count ? 'ok' : 'expired';
}

// ─── Telling the patient ────────────────────────────────────────────────────

function whatsappConfigured(): boolean {
  return process.env['WHATSAPP_PROVIDER']?.toLowerCase() === 'zernio'
    ? !!(process.env['ZERNIO_API_KEY'] && process.env['ZERNIO_WHATSAPP_ACCOUNT_ID'])
    : !!(process.env['WHATSAPP_API_TOKEN'] && process.env['WHATSAPP_PHONE_NUMBER_ID']);
}

/**
 * Let the patient know a message is waiting: a push notification to the
 * mobile app and a short WhatsApp with a link — never the message itself, so
 * nothing medical lands in another app. At most once per conversation per half
 * hour, and only while they haven't opened it since the last alert.
 */
export async function notifyPatient(supabase: SupabaseClient, thread: ThreadRow, doctorName: string): Promise<void> {
  try {
    const last = thread.patient_notified_at ? Date.parse(thread.patient_notified_at) : 0;
    const seenSince = thread.patient_read_at && thread.patient_notified_at && thread.patient_read_at > thread.patient_notified_at;
    if (last && Date.now() - last < NOTIFY_EVERY_MS && !seenSince) return;

    const { data: rows } = await supabase
      .from('patients')
      .select('expo_push_token')
      .eq('phone_number', thread.patient_phone)
      .not('expo_push_token', 'is', null)
      .limit(3);
    await Promise.allSettled(
      (rows ?? []).map((r) => sendMessageFromDoctor(r.expo_push_token as string, thread.doctor_id, doctorName, 'ar'))
    );

    if (whatsappConfigured()) {
      await sendWhatsAppMessage(
        thread.patient_phone,
        `عندك رسالة جديدة من د. ${doctorName} على دكتور تريو 💬\nافتحها من هنا: ${SITE_ORIGIN}/ar/messages`
      );
    }
    await supabase.from('doctor_patient_threads').update({ patient_notified_at: new Date().toISOString() }).eq('id', thread.id);
  } catch (err) {
    console.error('[messages] notify failed:', err instanceof Error ? err.message : err);
  }
}

/** Short display name for a doctor, without a doubled "د.". */
export function plainDoctorName(name: string | null | undefined): string {
  return (name ?? '').replace(/^\s*(د\.|دكتور|Dr\.?)\s*/i, '').trim();
}
