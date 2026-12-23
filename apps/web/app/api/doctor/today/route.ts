import { normalizePatientPhone } from '@triaji/shared/constants/phone';
import { bookingsAwaitingPayment } from '@triaji/shared/lib/booking/awaiting-payment';
import { NextRequest, NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { authenticateDoctorWorkspace, getDoctorServiceClient } from '@/lib/auth/doctor-account';
import { complaintOf } from '@/lib/doctor/quick-assessment/input';
import { higher } from '@/lib/doctor/quick-assessment/safety';
import { saveAssessment, savedOn, savedUrgencies, unseal } from '@/lib/doctor/quick-assessment/saved';
import { toVisitType } from '@/lib/doctor/visit-types';
import { isAt, onlyAt, workDay } from '@/lib/doctor/work-place';
import { openWalkInExam } from '@/lib/doctor/walk-in-exam';
import { announceRegistered as announce, cairoToday, enqueue as enqueueEntry, primaryTenant, type QueueSource } from '@/lib/doctor/queue';
import {
  sendCalledNotification,
  sendAlmostNextNotification,
  sendQueueAnnouncement,
  queueMessagingConfigured,
} from '@triaji/shared/lib/clinic/queue-notifications';

export const dynamic = 'force-dynamic';

/**
 * Doctor work-day screen — one view of today's patients for the signed-in doctor.
 *
 * GET merges three sources for the day:
 *   - bookings        (appointment_datetime is a floating clinic-local wall clock,
 *                      see lib/slots.ts — "today" is the Cairo calendar date)
 *   - clinic_queue    (walk-ins and checked-in bookings, numbered per doctor/day)
 *   - clinic_invoices (what was billed / paid, incl. the insurance share)
 *
 * POST runs the front-desk actions a doctor without a receptionist needs:
 * check_in, walk_in, link_assessment, call_next, call, complete, no_show, open_exam. They mirror the admin
 * reception endpoints (apps/admin/app/api/admin/queue/*) but are scoped to the
 * doctor's own rows instead of a tenant admin.
 */

type QueueStatus = 'waiting' | 'called' | 'completed' | 'no_show' | 'left' | 'skipped';
type BookingStatus = 'pending' | 'confirmed' | 'cancelled' | 'completed' | 'no_show';

export type TodayRowState =
  | 'expected'
  | 'waiting'
  | 'called'
  | 'completed'
  | 'no_show'
  | 'cancelled'
  | 'left';

interface QueueRow {
  id: string;
  tenant_id: string;
  queue_number: number;
  status: QueueStatus;
  source: QueueSource;
  booking_id: string | null;
  patient_name_ar: string;
  patient_phone: string | null;
  chief_complaint_ar: string | null;
  arrived_at: string;
  called_at: string | null;
  /** migration 079 — absent before it is applied */
  visit_type_id?: string | null;
  /** the doctor's clinic (migration 097) */
  location_id?: string | null;
}

interface PatientEmbed { name_ar: string | null; phone_number: string | null }
interface SummaryEmbed { chief_complaint_ar: string | null; urgency_level: 'routine' | 'urgent' | 'emergency' | null }
interface SessionEmbed { session_summaries: SummaryEmbed | SummaryEmbed[] | null }
interface BookingRow {
  id: string;
  tenant_id: string | null;
  slot_id: string | null;
  appointment_datetime: string;
  appointment_type: 'in_person' | 'telehealth' | null;
  status: BookingStatus;
  patients: PatientEmbed | PatientEmbed[] | null;
  triage_sessions: SessionEmbed | SessionEmbed[] | null;
}

interface InvoiceRow {
  id: string;
  invoice_number: string | null;
  booking_id: string | null;
  queue_entry_id: string | null;
  subtotal_egp: number | string;
  discount_egp: number | string;
  insurance_covered: number | string;
  patient_pays_egp: number | string;
  status: 'draft' | 'issued' | 'paid' | 'cancelled';
}

export interface TodayBilling {
  total: number;
  insurance: number;
  patient_pays: number;
  paid: boolean;
  /** The oldest unpaid invoice, so the screen can record its payment. */
  unpaid_invoice_id: string | null;
  invoice_numbers: string[];
  /** For the printable receipt (/doctor/invoice/[id]). */
  invoice_ids: string[];
}

export interface TodayRow {
  key: string;
  queue_id: string | null;
  booking_id: string | null;
  queue_number: number | null;
  appointment_datetime: string | null;
  arrived_at: string | null;
  source: 'booking' | 'walk_in';
  /** The patient checked themselves in (kiosk or QR), migration 089. */
  self_check_in: boolean;
  /** The patient still has to pay online for this booking. */
  awaiting_payment: boolean;
  appointment_type: 'in_person' | 'telehealth';
  patient_name: string | null;
  patient_phone: string | null;
  chief_complaint: string | null;
  urgency: 'routine' | 'urgent' | 'emergency' | null;
  state: TodayRowState;
  billing: TodayBilling | null;
  /** The visit type (كشف / استشارة …) and its price, when known. */
  visit_type: { id: string; name: string; price_egp: number | null } | null;
}

/** Most patients one announcement goes to. */
const MAX_ANNOUNCE = 100;

const T = {
  unauthorized: { ar: 'غير مصرح. يرجى تسجيل الدخول', en: 'Not signed in' },
  noProfile: { ar: 'حسابك لسه مش مربوط بملف طبيب', en: 'Your account is not linked to a doctor profile yet' },
  noClinic: {
    ar: 'لازم تربط عيادة بحسابك من الإعدادات الأول',
    en: 'Link a clinic to your account in Settings first',
  },
  notFound: { ar: 'المريض ده مش موجود في قايمتك', en: 'That patient is not on your list' },
  alreadyIn: { ar: 'المريض ده متسجل حضوره بالفعل', en: 'This patient is already checked in' },
  assessmentOld: { ar: 'التقييم ده انتهت صلاحيته. اعمل التقييم تاني.', en: 'This assessment has expired. Please run it again.' },
  assessmentTaken: { ar: 'التقييم ده متسجل قبل كده', en: 'This assessment is already saved' },
  assessmentFailed: { ar: 'التقييم متحفظش. حاول تاني.', en: 'The assessment was not saved. Please try again.' },
  visitOver: { ar: 'زيارة المريض ده خلصت النهارده', en: 'This patient’s visit is already over today' },
  noneWaiting: { ar: 'مفيش مرضى في الانتظار', en: 'No patients waiting' },
  nameRequired: { ar: 'اسم المريض مطلوب', en: 'Patient name is required' },
  phoneRequired: { ar: 'رقم موبايل المريض مطلوب ولازم يكون صحيح', en: 'A valid patient phone number is required' },
  doctorOnly: { ar: 'الكشف بيفتحه الطبيب بس', en: 'Only the doctor can open the exam' },
  examPhone: {
    ar: 'المريض ده متسجل من غير رقم موبايل صحيح، فمينفعش نفتحله كشف',
    en: 'This patient was added without a valid phone number, so an exam cannot be opened',
  },
  examClosed: { ar: 'الزيارة دي اتقفلت من غير كشف', en: 'This visit was closed without an exam' },
  badAction: { ar: 'إجراء غير معروف', en: 'Unknown action' },
  messageRequired: { ar: 'اكتب الرسالة اللي عايز تبعتها', en: 'Write the message to send' },
  nobodyToNotify: { ar: 'مفيش مرضى ليهم رقم موبايل نبعتلهم', en: 'There is nobody with a phone number to notify' },
  messagingOff: {
    ar: 'خدمة واتساب مش متفعّلة دلوقتي، فالرسالة متبعتتش. بلّغ المرضى بنفسك.',
    en: 'WhatsApp is not set up yet, so nothing was sent. Please tell the patients yourself.',
  },
  failed: { ar: 'حدث خطأ غير متوقع', en: 'Something went wrong, please try again' },
} as const;

type Locale = 'ar' | 'en';

/** PostgREST returns embedded relations as an object or a single-element array. */
function first<T>(v: T | T[] | null | undefined): T | null {
  return Array.isArray(v) ? (v[0] ?? null) : (v ?? null);
}

function nextDay(date: string): string {
  const d = new Date(`${date}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

function num(v: number | string | null | undefined): number {
  const n = typeof v === 'string' ? parseFloat(v) : (v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function maskPhone(phone: string | null): string | null {
  if (!phone) return null;
  if (phone.length < 8) return phone;
  return `${phone.slice(0, 3)}****${phone.slice(-4)}`;
}

function billingFrom(invoices: InvoiceRow[]): TodayBilling | null {
  const live = invoices.filter((i) => i.status !== 'cancelled');
  if (live.length === 0) return null;
  return {
    total: live.reduce((s, i) => s + num(i.subtotal_egp) - num(i.discount_egp), 0),
    insurance: live.reduce((s, i) => s + num(i.insurance_covered), 0),
    patient_pays: live.reduce((s, i) => s + num(i.patient_pays_egp), 0),
    paid: live.every((i) => i.status === 'paid'),
    unpaid_invoice_id: live.find((i) => i.status !== 'paid')?.id ?? null,
    invoice_numbers: live.map((i) => i.invoice_number).filter(Boolean) as string[],
    invoice_ids: live.map((i) => i.id),
  };
}

function queueState(status: QueueStatus): TodayRowState {
  if (status === 'skipped') return 'waiting';
  return status;
}

function bookingState(status: BookingStatus): TodayRowState {
  if (status === 'pending' || status === 'confirmed') return 'expected';
  return status;
}

/** Insert a queue entry with the next number (shared with self check-in). */
function enqueue(supabase: SupabaseClient, row: Parameters<typeof enqueueEntry>[1]): Promise<QueueRow> {
  return enqueueEntry<QueueRow>(supabase, row);
}

// ─── GET ────────────────────────────────────────────────────────────────────

export async function GET(request: NextRequest) {
  const locale: Locale = request.nextUrl.searchParams.get('locale') === 'en' ? 'en' : 'ar';
  try {
    const account = await authenticateDoctorWorkspace(request);
    if (!account) {
      return NextResponse.json({ error: T.unauthorized[locale] }, { status: 401 });
    }
    if (!account.doctor_id) {
      return NextResponse.json({ error: T.noProfile[locale] }, { status: 400 });
    }

    const doctorId = account.doctor_id;
    const supabase = getDoctorServiceClient();
    const day = cairoToday();
    // "I'm at": the clinic the day is at (only matters with several clinics).
    const wd = await workDay(supabase, doctorId, request.nextUrl.searchParams.get('location'), day);

    const [bookingsRes, queueRes, invoicesRes, doctorRes] = await Promise.all([
      // bookings.session_id and triage_sessions.booking_id both relate these
      // tables; the embed names the session that led to the booking.
      onlyAt(
        supabase
          .from('bookings')
          .select(`
            id, tenant_id, slot_id, appointment_datetime, appointment_type, status,
            patients(name_ar, phone_number),
            triage_sessions!session_id(session_summaries(chief_complaint_ar, urgency_level))
          `)
          .eq('doctor_id', doctorId)
          .gte('appointment_datetime', `${day}T00:00:00.000Z`)
          .lt('appointment_datetime', `${nextDay(day)}T00:00:00.000Z`),
        wd
      ).order('appointment_datetime', { ascending: true }),
      onlyAt(
        supabase
          .from('clinic_queue')
          // '*' so the screen keeps working whether or not migration 079
          // (visit_type_id) is applied yet.
          .select('*')
          .eq('doctor_id', doctorId)
          .eq('queue_date', day),
        wd
      ).order('queue_number', { ascending: true }),
      onlyAt(
        supabase
          .from('clinic_invoices')
          .select(
            'id, invoice_number, booking_id, queue_entry_id, subtotal_egp, discount_egp, insurance_covered, patient_pays_egp, status'
          )
          .eq('doctor_id', doctorId)
          .eq('invoice_date', day),
        wd
      ).order('created_at', { ascending: true }),
      supabase
        .from('doctors')
        .select('tenant_id, consultation_fee_egp')
        .eq('id', doctorId)
        .maybeSingle(),
    ]);

    if (bookingsRes.error || queueRes.error) {
      console.error(
        '[doctor/today] load failed:',
        bookingsRes.error?.message ?? queueRes.error?.message
      );
      return NextResponse.json({ error: T.failed[locale] }, { status: 500 });
    }

    const bookings = (bookingsRes.data ?? []) as unknown as BookingRow[];
    const queue = (queueRes.data ?? []) as QueueRow[];
    // Invoices are optional context; a missing table/column must not hide the day.
    const invoices = invoicesRes.error ? [] : ((invoicesRes.data ?? []) as InvoiceRow[]);

    // Visit types: walk-ins carry one on the queue entry; bookings inherit the
    // type of the slot they were booked into.
    const slotIds = bookings.map((b) => b.slot_id).filter(Boolean) as string[];
    const [assessed, typesRes, slotsRes] = await Promise.all([
      savedUrgencies(supabase, queue.map((q) => q.id)),
      supabase.from('doctor_visit_types').select('*').eq('doctor_id', doctorId),
      slotIds.length > 0
        ? supabase.from('doctor_availability').select('id, visit_type_id').in('id', slotIds)
        : Promise.resolve({ data: [] as { id: string; visit_type_id: string | null }[], error: null }),
    ]);
    const visitTypes = typesRes.error ? [] : (typesRes.data ?? []).map((r) => toVisitType(r as Record<string, unknown>));
    const typeById = new Map(visitTypes.map((v) => [v.id, v]));
    const slotType = new Map(
      ((slotsRes.error ? [] : slotsRes.data) ?? []).map((s) => [s.id as string, (s.visit_type_id as string | null) ?? null])
    );
    const visitTypeFor = (typeId: string | null | undefined) => {
      const v = typeId ? typeById.get(typeId) : undefined;
      return v ? { id: v.id, name: v.name, price_egp: v.price_egp } : null;
    };
    const bookingTypeId = (b: BookingRow | undefined) => (b?.slot_id ? slotType.get(b.slot_id) : null);

    const bookingById = new Map(bookings.map((b) => [b.id, b]));
    const queuedBookingIds = new Set(queue.map((q) => q.booking_id).filter(Boolean) as string[]);

    const awaiting = await bookingsAwaitingPayment(supabase, bookings);
    const rows: TodayRow[] = [];

    for (const q of queue) {
      const booking = q.booking_id ? bookingById.get(q.booking_id) : undefined;
      const summary = booking
        ? first(first(booking.triage_sessions)?.session_summaries ?? null)
        : null;
      let state = queueState(q.status);
      // A consultation finished from the exam screen completes the booking but
      // not the queue entry — trust the booking in that case.
      if (booking?.status === 'completed' && (state === 'waiting' || state === 'called')) {
        state = 'completed';
      }
      rows.push({
        key: `q:${q.id}`,
        queue_id: q.id,
        booking_id: q.booking_id,
        queue_number: q.queue_number,
        // A walk-in has no appointment, even once its exam was opened.
        appointment_datetime: q.source === 'walk_in' ? null : (booking?.appointment_datetime ?? null),
        arrived_at: q.arrived_at,
        source: q.source === 'walk_in' ? 'walk_in' : 'booking',
        self_check_in: q.source === 'self_check_in',
        awaiting_payment: false,
        appointment_type: booking?.appointment_type ?? 'in_person',
        patient_name: q.patient_name_ar || first(booking?.patients)?.name_ar || null,
        patient_phone: maskPhone(q.patient_phone ?? first(booking?.patients)?.phone_number ?? null),
        chief_complaint: q.chief_complaint_ar ?? summary?.chief_complaint_ar ?? null,
        // The more urgent of the online triage and the clinic's quick assessment.
        urgency: assessed.has(q.id) ? higher(assessed.get(q.id)!, summary?.urgency_level ?? 'routine') : (summary?.urgency_level ?? null),
        state,
        visit_type: visitTypeFor(q.visit_type_id ?? bookingTypeId(booking)),
        billing: billingFrom(
          invoices.filter(
            (i) => i.queue_entry_id === q.id || (q.booking_id && i.booking_id === q.booking_id)
          )
        ),
      });
    }

    for (const b of bookings) {
      if (queuedBookingIds.has(b.id)) continue;
      const patient = first(b.patients);
      const summary = first(first(b.triage_sessions)?.session_summaries ?? null);
      rows.push({
        key: `b:${b.id}`,
        queue_id: null,
        booking_id: b.id,
        queue_number: null,
        appointment_datetime: b.appointment_datetime,
        arrived_at: null,
        source: 'booking',
        self_check_in: false,
        awaiting_payment: awaiting.has(b.id),
        appointment_type: b.appointment_type ?? 'in_person',
        patient_name: patient?.name_ar ?? null,
        patient_phone: maskPhone(patient?.phone_number ?? null),
        chief_complaint: summary?.chief_complaint_ar ?? null,
        urgency: summary?.urgency_level ?? null,
        state: bookingState(b.status),
        visit_type: visitTypeFor(bookingTypeId(b)),
        billing: billingFrom(invoices.filter((i) => i.booking_id === b.id)),
      });
    }

    // Work order: who's in the room, the queue by number, who's still expected
    // by appointment time, then everything that's finished.
    const rank: Record<TodayRowState, number> = {
      called: 0,
      waiting: 1,
      expected: 2,
      completed: 3,
      no_show: 4,
      left: 4,
      cancelled: 5,
    };
    rows.sort((a, b) => {
      if (rank[a.state] !== rank[b.state]) return rank[a.state] - rank[b.state];
      if (a.queue_number != null && b.queue_number != null) return a.queue_number - b.queue_number;
      return (a.appointment_datetime ?? '').localeCompare(b.appointment_datetime ?? '');
    });

    const billed = rows.map((r) => r.billing).filter(Boolean) as TodayBilling[];
    const stats = {
      total: rows.filter((r) => r.state !== 'cancelled').length,
      expected: rows.filter((r) => r.state === 'expected').length,
      waiting: rows.filter((r) => r.state === 'waiting').length,
      completed: rows.filter((r) => r.state === 'completed').length,
      no_show: rows.filter((r) => r.state === 'no_show' || r.state === 'left').length,
      collected: billed.filter((b) => b.paid).reduce((s, b) => s + b.patient_pays, 0),
      outstanding: billed.filter((b) => !b.paid).reduce((s, b) => s + b.patient_pays, 0),
      insurance: billed.reduce((s, b) => s + b.insurance, 0),
    };
    // Day totals are the doctor's to see; an assistant still sees each row's bill.
    const money = account.actor.role === 'doctor';

    return NextResponse.json({
      date: day,
      doctor_name_ar: account.name_ar,
      viewer_role: account.actor.role,
      totals_hidden: !money,
      visit_types: visitTypes,
      has_clinic: !!(wd.place?.tenant_id ?? doctorRes.data?.tenant_id),
      // The day's clinic sets the visit price; the doctor's own is the fallback.
      consultation_fee_egp:
        wd.place?.visit_fee_egp ??
        (doctorRes.data?.consultation_fee_egp != null ? num(doctorRes.data.consultation_fee_egp) : null),
      work_place: wd.place ? { id: wd.place.id, name_ar: wd.place.name_ar, name_en: wd.place.name_en } : null,
      places: wd.places,
      several_places: wd.several,
      today_place_id: wd.today_place_id,
      rows,
      stats: money ? stats : { ...stats, collected: null, outstanding: null, insurance: null },
    });
  } catch (err) {
    console.error('[doctor/today] GET failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: T.failed[locale] }, { status: 500 });
  }
}

// ─── POST ───────────────────────────────────────────────────────────────────

interface ActionBody {
  action?: 'check_in' | 'walk_in' | 'link_assessment' | 'call_next' | 'call' | 'complete' | 'no_show' | 'notify_waiting' | 'open_exam';
  /** notify_waiting: the note to send, and whether patients not yet arrived get it too. */
  message?: string;
  audience?: 'waiting' | 'all';
  booking_id?: string;
  queue_id?: string;
  patient_name?: string;
  patient_phone?: string;
  chief_complaint?: string;
  visit_type_id?: string;
  /** walk_in, link_assessment: the sealed quick assessment to save with the patient. */
  assessment?: string;
  /** "I'm at": the clinic the action happens at. */
  location_id?: string;
  locale?: Locale;
}

export async function POST(request: NextRequest) {
  let locale: Locale = 'ar';
  try {
    const body = (await request.json()) as ActionBody;
    locale = body.locale === 'en' ? 'en' : 'ar';

    const account = await authenticateDoctorWorkspace(request);
    if (!account) {
      return NextResponse.json({ error: T.unauthorized[locale] }, { status: 401 });
    }
    if (!account.doctor_id) {
      return NextResponse.json({ error: T.noProfile[locale] }, { status: 400 });
    }

    const doctorId = account.doctor_id;
    const supabase = getDoctorServiceClient();
    const day = cairoToday();
    const now = new Date().toISOString();
    const wd = await workDay(supabase, doctorId, body.location_id, day);

    /** A queue entry, only if it belongs to this doctor today. */
    async function ownQueueEntry(id: string | undefined): Promise<QueueRow | null> {
      if (!id) return null;
      const { data } = await supabase
        .from('clinic_queue')
        .select('*')
        .eq('id', id)
        .eq('doctor_id', doctorId)
        .eq('queue_date', day)
        .maybeSingle();
      return (data as QueueRow | null) ?? null;
    }

    /** A booking, only if it belongs to this doctor. */
    async function ownBooking(id: string | undefined) {
      if (!id) return null;
      const { data } = await supabase
        .from('bookings')
        .select('id, tenant_id, patient_id, status, patients(name_ar, phone_number)')
        .eq('id', id)
        .eq('doctor_id', doctorId)
        .maybeSingle();
      return data;
    }

    async function callEntry(entry: QueueRow) {
      const { data: updated, error } = await supabase
        .from('clinic_queue')
        .update({ status: 'called', called_at: now })
        .eq('id', entry.id)
        .select()
        .single();
      if (error) throw new Error(error.message);

      // Notifications are best-effort: never fail the call because WhatsApp did.
      try {
        if (entry.patient_phone) {
          const { data: room } = await supabase
            .from('clinic_rooms')
            .select('name_ar')
            .eq('doctor_id', doctorId)
            .eq('tenant_id', entry.tenant_id)
            .eq('is_active', true)
            .limit(1)
            .maybeSingle();
          await sendCalledNotification(entry.patient_phone, (room?.name_ar as string | undefined) ?? '');
        }
        // Next in line at the called patient's own clinic, not at another one.
        const calledAt =
          wd.places.find((p) => (entry.location_id ? p.id === entry.location_id : p.is_main)) ??
          (entry.location_id ? { id: entry.location_id, is_main: false } : wd.place);
        const { data: upNext } = await onlyAt(
          supabase
            .from('clinic_queue')
            .select('patient_phone')
            .eq('doctor_id', doctorId)
            .eq('queue_date', day)
            .eq('status', 'waiting'),
          { several: wd.several, place: calledAt }
        )
          .order('queue_number', { ascending: true })
          .limit(1)
          .maybeSingle();
        if (upNext?.patient_phone) {
          await sendAlmostNextNotification(upNext.patient_phone as string);
        }
      } catch (err) {
        console.error('[doctor/today] queue notification failed:', err instanceof Error ? err.message : err);
      }

      return updated;
    }

    /** Tell a patient their number (best effort, honest about the outcome). */
    const announceRegistered = (entry: QueueRow) => announce(supabase, doctorId, day, entry);

    switch (body.action) {
      case 'notify_waiting': {
        const text = typeof body.message === 'string' ? body.message.trim().replace(/\s+\n/g, '\n').slice(0, 300) : '';
        if (text.length < 3) {
          return NextResponse.json({ error: T.messageRequired[locale] }, { status: 400 });
        }

        // Everyone in the waiting room, and (audience 'all') today's booked
        // patients who have not arrived yet. One message per phone number.
        const phones = new Set<string>();
        let withoutPhone = 0;
        const add = (phone: string | null | undefined) => {
          if (phone) phones.add(phone);
          else withoutPhone += 1;
        };

        const { data: waiting, error: waitingError } = await supabase
          .from('clinic_queue')
          .select('patient_phone, booking_id, location_id')
          .eq('doctor_id', doctorId)
          .eq('queue_date', day)
          .eq('status', 'waiting')
          .limit(MAX_ANNOUNCE);
        if (waitingError) throw new Error(waitingError.message);
        for (const w of waiting ?? []) {
          if (isAt(w.location_id as string | null, wd)) add(w.patient_phone as string | null);
        }

        if (body.audience === 'all') {
          const { data: inQueue } = await supabase
            .from('clinic_queue')
            .select('booking_id')
            .eq('doctor_id', doctorId)
            .eq('queue_date', day)
            .not('booking_id', 'is', null);
          const arrived = new Set((inQueue ?? []).map((q) => q.booking_id as string));
          const { data: expected, error: expectedError } = await supabase
            .from('bookings')
            .select('id, location_id, patients(phone_number)')
            .eq('doctor_id', doctorId)
            .in('status', ['pending', 'confirmed'])
            .gte('appointment_datetime', `${day}T00:00:00.000Z`)
            .lte('appointment_datetime', `${day}T23:59:59.999Z`)
            .limit(MAX_ANNOUNCE);
          if (expectedError) throw new Error(expectedError.message);
          for (const b of expected ?? []) {
            if (arrived.has(b.id as string) || !isAt(b.location_id as string | null, wd)) continue;
            add(first(b.patients as PatientEmbed | PatientEmbed[] | null)?.phone_number);
          }
        }

        const recipients = [...phones].slice(0, MAX_ANNOUNCE);
        if (recipients.length === 0) {
          return NextResponse.json({ error: T.nobodyToNotify[locale] }, { status: 404 });
        }
        if (!queueMessagingConfigured()) {
          return NextResponse.json({ error: T.messagingOff[locale], recipients: recipients.length }, { status: 503 });
        }

        const results = await Promise.allSettled(
          recipients.map((phone) => sendQueueAnnouncement(phone, text, account.name_ar))
        );
        const sent = results.filter((r) => r.status === 'fulfilled' && r.value.success).length;
        return NextResponse.json({
          success: true,
          sent,
          failed: recipients.length - sent,
          without_phone: withoutPhone,
        });
      }

      case 'check_in': {
        const booking = await ownBooking(body.booking_id);
        if (!booking) {
          return NextResponse.json({ error: T.notFound[locale] }, { status: 404 });
        }

        const { data: existing } = await supabase
          .from('clinic_queue')
          .select('id')
          .eq('booking_id', booking.id)
          .eq('queue_date', day)
          .limit(1)
          .maybeSingle();
        if (existing) {
          return NextResponse.json({ error: T.alreadyIn[locale] }, { status: 409 });
        }

        const tenantId = (booking.tenant_id as string | null) ?? (await primaryTenant(supabase, doctorId));
        if (!tenantId) {
          return NextResponse.json({ error: T.noClinic[locale] }, { status: 400 });
        }

        const patient = first(booking.patients as PatientEmbed | PatientEmbed[] | null);
        const entry = await enqueue(supabase, {
          tenant_id: tenantId,
          doctor_id: doctorId,
          queue_date: day,
          patient_id: (booking.patient_id as string | null) ?? null,
          patient_name_ar: patient?.name_ar || (locale === 'en' ? 'Patient' : 'مريض'),
          patient_phone: patient?.phone_number ?? null,
          source: 'online_booking',
          booking_id: booking.id as string,
        });

        if (booking.status === 'pending') {
          await supabase.from('bookings').update({ status: 'confirmed' }).eq('id', booking.id);
        }

        return NextResponse.json({ success: true, entry, notification: await announceRegistered(entry) });
      }

      case 'walk_in': {
        // Only accept one of this doctor's own visit types.
        let walkInType: string | undefined;
        if (body.visit_type_id) {
          const { data: vt } = await supabase
            .from('doctor_visit_types')
            .select('id')
            .eq('id', body.visit_type_id)
            .eq('doctor_id', doctorId)
            .maybeSingle();
          walkInType = (vt?.id as string | undefined) ?? undefined;
        }
        const name = body.patient_name?.trim();
        if (!name) {
          return NextResponse.json({ error: T.nameRequired[locale] }, { status: 400 });
        }
        // The phone is what tells two patients with the same name apart.
        const walkInPhone = normalizePatientPhone(body.patient_phone);
        if (!walkInPhone) {
          return NextResponse.json({ error: T.phoneRequired[locale] }, { status: 400 });
        }
        // The facility of the clinic the doctor is at, else their own.
        const tenantId = wd.place?.tenant_id ?? (await primaryTenant(supabase, doctorId));
        if (!tenantId) {
          return NextResponse.json({ error: T.noClinic[locale] }, { status: 400 });
        }

        const assessment = body.assessment ? unseal(body.assessment, doctorId) : null;
        if (body.assessment && !assessment) {
          return NextResponse.json({ error: T.assessmentOld[locale] }, { status: 400 });
        }
        // A second tap must not queue the same patient twice.
        if (assessment && (await savedOn(supabase, assessment.id))) {
          return NextResponse.json({ error: T.assessmentTaken[locale] }, { status: 409 });
        }

        const entry = await enqueue(supabase, {
          ...(wd.place ? { location_id: wd.place.id } : {}),
          tenant_id: tenantId,
          doctor_id: doctorId,
          queue_date: day,
          patient_name_ar: name,
          patient_phone: walkInPhone,
          source: 'walk_in',
          chief_complaint_ar: body.chief_complaint?.trim() || (assessment && complaintOf(assessment.patient.symptoms, locale)) || null,
          ...(walkInType ? { visit_type_id: walkInType } : {}),
        });

        // The patient is in the queue either way; the screen offers to save again.
        const saved = assessment ? (await saveAssessment(supabase, assessment, entry.id, account.actor)) === 'saved' : undefined;
        return NextResponse.json({ success: true, entry, assessment_saved: saved, notification: await announceRegistered(entry) });
      }

      case 'link_assessment': {
        const assessment = unseal(body.assessment, doctorId);
        if (!assessment) return NextResponse.json({ error: T.assessmentOld[locale] }, { status: 400 });
        const entry = await ownQueueEntry(body.queue_id);
        if (!entry) return NextResponse.json({ error: T.notFound[locale] }, { status: 404 });
        if (!['waiting', 'skipped', 'called'].includes(entry.status)) {
          return NextResponse.json({ error: T.visitOver[locale] }, { status: 409 });
        }
        const outcome = await saveAssessment(supabase, assessment, entry.id, account.actor);
        if (outcome === 'taken') return NextResponse.json({ error: T.assessmentTaken[locale] }, { status: 409 });
        if (outcome === 'failed') return NextResponse.json({ error: T.assessmentFailed[locale] }, { status: 500 });
        return NextResponse.json({ success: true, entry });
      }

      case 'call_next': {
        // The next patient waiting at the clinic the doctor is at.
        const { data: next } = await onlyAt(
          supabase
            .from('clinic_queue')
            .select('*')
            .eq('doctor_id', doctorId)
            .eq('queue_date', day)
            .eq('status', 'waiting'),
          wd
        )
          .order('queue_number', { ascending: true })
          .limit(1)
          .maybeSingle();
        if (!next) {
          return NextResponse.json({ error: T.noneWaiting[locale] }, { status: 404 });
        }
        const entry = await callEntry(next as QueueRow);
        return NextResponse.json({ success: true, entry });
      }

      case 'call': {
        const entry = await ownQueueEntry(body.queue_id);
        if (!entry) {
          return NextResponse.json({ error: T.notFound[locale] }, { status: 404 });
        }
        const updated = await callEntry(entry);
        return NextResponse.json({ success: true, entry: updated });
      }

      case 'complete':
      case 'no_show': {
        const entry = await ownQueueEntry(body.queue_id);
        const bookingId = entry?.booking_id ?? body.booking_id;
        const booking = bookingId ? await ownBooking(bookingId) : null;
        if (!entry && !booking) {
          return NextResponse.json({ error: T.notFound[locale] }, { status: 404 });
        }

        if (entry) {
          const update: Record<string, unknown> = { status: body.action, completed_at: now };
          if (body.action === 'complete') {
            update.status = 'completed';
            if (entry.called_at) {
              update.wait_minutes_actual = Math.round(
                (new Date(entry.called_at).getTime() - new Date(entry.arrived_at).getTime()) / 60000
              );
            }
          }
          const { error } = await supabase.from('clinic_queue').update(update).eq('id', entry.id);
          if (error) throw new Error(error.message);
        }

        if (booking && booking.status !== 'completed' && booking.status !== 'cancelled') {
          await supabase
            .from('bookings')
            .update({
              status: body.action === 'complete' ? 'completed' : 'no_show',
              ...(body.action === 'complete' ? {} : { no_show_at: now, no_show_by: 'doctor' }),
              updated_at: now,
            })
            .eq('id', booking.id);
        }

        return NextResponse.json({ success: true });
      }

      case 'open_exam': {
        // The exam is the doctor's; assistants run the front desk.
        if (account.actor.role !== 'doctor') {
          return NextResponse.json({ error: T.doctorOnly[locale] }, { status: 403 });
        }
        const entry = await ownQueueEntry(body.queue_id);
        if (!entry) {
          return NextResponse.json({ error: T.notFound[locale] }, { status: 404 });
        }
        const opened = await openWalkInExam(supabase, doctorId, entry, account.actor);
        if ('problem' in opened) {
          const why = opened.problem === 'phone' ? T.examPhone : T.examClosed;
          return NextResponse.json({ error: why[locale] }, { status: 409 });
        }
        return NextResponse.json({ success: true, booking_id: opened.booking_id });
      }

      default:
        return NextResponse.json({ error: T.badAction[locale] }, { status: 400 });
    }
  } catch (err) {
    console.error('[doctor/today] POST failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: T.failed[locale] }, { status: 500 });
  }
}
