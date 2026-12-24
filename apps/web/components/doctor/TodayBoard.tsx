'use client';

import { insurerPricing } from '@triaji/shared/lib/billing/insurer-pricing';
import { placeQuery, storedWorkPlace, useWorkPlace } from '@/lib/doctor/work-place-client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { onSoundChange, playChime, setSoundOn, soundOn } from '@/lib/ui/notify-sound';
import Link from 'next/link';
import type { Lang } from '@triaji/shared/i18n';
import { formatSlotClock } from '@/lib/slots';
import { normalizePatientPhone } from '@triaji/shared/constants/phone';
import { useDoctorView } from './DoctorViewContext';
import BookAppointmentForm from './BookAppointmentForm';
import SelfCheckInDialog from './SelfCheckInDialog';
import OpenExamButton from './OpenExamButton';
import { NowSeeingCard, queueParts } from './NowSeeing';
import ChoiceInput from './ChoiceInput';

type RowState = 'expected' | 'waiting' | 'called' | 'completed' | 'no_show' | 'cancelled' | 'left';

interface Billing {
  total: number;
  insurance: number;
  patient_pays: number;
  paid: boolean;
  unpaid_invoice_id?: string | null;
  invoice_numbers?: string[];
  invoice_ids?: string[];
}

interface Row {
  key: string;
  queue_id: string | null;
  booking_id: string | null;
  queue_number: number | null;
  appointment_datetime: string | null;
  arrived_at: string | null;
  source: 'booking' | 'walk_in';
  /** Checked themselves in (kiosk or QR poster). */
  self_check_in?: boolean;
  awaiting_payment?: boolean;
  appointment_type: 'in_person' | 'telehealth';
  patient_name: string | null;
  patient_phone: string | null;
  chief_complaint: string | null;
  urgency: 'routine' | 'urgent' | 'emergency' | null;
  state: RowState;
  billing: Billing | null;
  visit_type?: VisitTypeRef | null;
}

interface VisitTypeRef {
  id: string;
  name: string;
  price_egp: number | null;
}

interface VisitTypeOption extends VisitTypeRef {
  is_default: boolean;
}

interface TodayData {
  date: string;
  doctor_name_ar: string;
  has_clinic: boolean;
  consultation_fee_egp: number | null;
  /** "I'm at" (stage D): the clinic this day is shown for, with several clinics. */
  work_place?: { id: string; name_ar: string; name_en: string | null } | null;
  several_places?: boolean;
  viewer_role?: 'doctor' | 'assistant';
  visit_types?: VisitTypeOption[];
  rows: Row[];
  stats: {
    total: number;
    expected: number;
    waiting: number;
    completed: number;
    no_show: number;
    /** null for an assistant: day totals are the doctor's to see */
    collected: number | null;
    outstanding: number | null;
    insurance: number | null;
  };
}

interface ActionResult {
  success?: boolean;
  error?: string;
  entry?: { queue_number?: number };
  /** Whether the "you are registered, your number is…" WhatsApp went out. */
  notification?: 'sent' | 'failed' | 'not_configured' | 'no_phone';
  sent?: number;
  failed?: number;
  without_phone?: number;
}

type Action = 'check_in' | 'walk_in' | 'call_next' | 'call' | 'complete' | 'no_show' | 'notify_waiting';

const REFRESH_MS = 30_000;

const T = {
  title:         { ar: 'يوم العمل', en: 'Today' },
  refresh:       { ar: 'تحديث', en: 'Refresh' },
  addWalkIn:     { ar: 'إضافة مريض بدون حجز', en: 'Add walk-in' },
  bookAppt:      { ar: '📅 حجز موعد', en: '📅 Book appointment' },
  screen:        { ar: 'شاشة الانتظار', en: 'Waiting-room screen' },
  deskScreen:    { ar: 'شاشة المساعد', en: 'Assistant screen' },
  openExam:      { ar: 'فتح الكشف', en: 'Open exam' },
  prescribe:     { ar: 'اكتب روشتة', en: 'Write prescription' },
  markDone:      { ar: 'تم الكشف', en: 'Mark done' },
  checkIn:       { ar: 'تسجيل حضور', en: 'Check in' },
  call:          { ar: 'نداء', en: 'Call' },
  noShow:        { ar: 'لم يحضر', en: 'No-show' },
  view:          { ar: 'عرض', en: 'View' },
  confirmNoShow: { ar: 'تأكيد: المريض ده محضرش؟', en: 'Mark this patient as a no-show?' },
  statTotal:     { ar: 'إجمالي اليوم', en: 'Total today' },
  statExpected:  { ar: 'لسه مجوش', en: 'Expected' },
  statWaiting:   { ar: 'في الانتظار', en: 'Waiting' },
  statDone:      { ar: 'تم الكشف', en: 'Seen' },
  statNoShow:    { ar: 'لم يحضر', en: 'No-shows' },
  collected:     { ar: 'المحصّل', en: 'Collected' },
  outstanding:   { ar: 'المتبقي', en: 'Outstanding' },
  insurance:     { ar: 'على التأمين', en: 'Insurance' },
  colNo:         { ar: '#', en: '#' },
  colPatient:    { ar: 'المريض', en: 'Patient' },
  colTime:       { ar: 'الموعد', en: 'Time' },
  colType:       { ar: 'النوع', en: 'Type' },
  colAmount:     { ar: 'المبلغ', en: 'Amount' },
  colStatus:     { ar: 'الحالة', en: 'Status' },
  colActions:    { ar: 'إجراء', en: 'Actions' },
  emergencyWaiting: { ar: 'حالة طارئة مستنية', en: 'Emergency waiting' },
  callNow:       { ar: 'نادي عليه دلوقتي', en: 'Call now' },
  walkInTag:     { ar: 'بدون حجز', en: 'Walk-in' },
  selfCheckIn:   { ar: 'الحضور الذاتي', en: 'Self check-in' },
  awaitingPay:   { ar: 'في انتظار الدفع', en: 'Awaiting payment' },
  selfTag:       { ar: 'سجّل بنفسه', en: 'Self check-in' },
  clinic:        { ar: 'عيادة', en: 'Clinic' },
  online:        { ar: 'أونلاين', en: 'Online' },
  paid:          { ar: 'مدفوع', en: 'Paid' },
  printReceipt:  { ar: 'طباعة الإيصال', en: 'Print receipt' },
  unpaid:        { ar: 'غير مدفوع', en: 'Unpaid' },
  insuranceShare:{ ar: 'التأمين', en: 'Insurance' },
  fee:           { ar: 'سعر الكشف', en: 'Fee' },
  visitType:     { ar: 'نوع الكشف', en: 'Visit type' },
  egp:           { ar: 'ج.م', en: 'EGP' },
  empty:         { ar: 'مفيش مرضى النهارده لحد دلوقتي', en: 'No patients today yet' },
  emptyHint:     {
    ar: 'المواعيد المحجوزة والمرضى اللي من غير حجز هيظهروا هنا.',
    en: 'Booked appointments and walk-ins will show up here.',
  },
  noClinic:      {
    ar: 'اربط عيادتك من الإعدادات عشان تقدر تسجّل الحضور وتنادي المرضى.',
    en: 'Link your clinic in Settings to check patients in and call them.',
  },
  settings:      { ar: 'الإعدادات', en: 'Settings' },
  queueNumberIs: { ar: 'المريض اتسجل، ورقمه', en: 'Registered. Queue number' },
  numberSent:    { ar: 'الرقم اتبعتله على واتساب.', en: 'The number was sent to them on WhatsApp.' },
  numberNotSent: { ar: 'الرسالة متبعتتش — قوله الرقم بنفسك.', en: 'No message went out — please tell them the number.' },
  announce:      { ar: 'تنبيه المرضى', en: 'Notify patients' },
  announceTitle: { ar: 'ابعت رسالة للمرضى', en: 'Message your patients' },
  announceHint:  {
    ar: 'رسالة واتساب واحدة لكل مريض ليه رقم موبايل. اختار رسالة جاهزة أو اكتب رسالتك.',
    en: 'One WhatsApp message to every patient with a phone number. Pick a ready message or write your own.',
  },
  announceLate15:{ ar: 'الدكتور هيتأخر حوالي ربع ساعة. نعتذر عن الانتظار.', en: 'The doctor is running about 15 minutes late. Sorry for the wait.' },
  announceLate30:{ ar: 'الدكتور هيتأخر حوالي نص ساعة. نعتذر عن الانتظار.', en: 'The doctor is running about 30 minutes late. Sorry for the wait.' },
  announceLate60:{ ar: 'الدكتور هيتأخر حوالي ساعة. نعتذر عن الانتظار.', en: 'The doctor is running about an hour late. Sorry for the wait.' },
  announceStarted:{ ar: 'الدكتور وصل والكشف بدأ. برجاء التواجد في العيادة.', en: 'The doctor has arrived and visits have started. Please be at the clinic.' },
  announceTurnSoon:{ ar: 'دورك قرّب. برجاء التواجد في العيادة.', en: 'Your turn is coming up. Please be at the clinic.' },
  announceCancelled:{ ar: 'نعتذر، مواعيد النهارده اتلغت. هنكلمك عشان نحدد ميعاد تاني.', en: 'Sorry, today\'s appointments are cancelled. We will call you to book a new time.' },
  soundOn:       { ar: 'الصوت شغّال', en: 'Sound on' },
  soundOff:      { ar: 'الصوت مقفول', en: 'Sound off' },
  soundOnHint:   { ar: 'صوت تنبيه لما مريض يوصل أو رسالة جديدة توصل. دوس عشان تقفله.', en: 'A chime when a patient arrives or a new message comes in. Click to turn it off.' },
  soundOffHint:  { ar: 'دوس عشان تشغّل صوت التنبيه على الجهاز ده.', en: 'Click to turn the chime on for this device.' },
  announcePlaceholder: { ar: 'اكتب الرسالة هنا…', en: 'Write the message here…' },
  announceWaiting:{ ar: 'اللي في الانتظار بس', en: 'Only those waiting' },
  announceAll:   { ar: 'وكمان اللي حاجزين ولسه موصلوش', en: 'Also booked patients not here yet' },
  announceSend:  { ar: 'إرسال', en: 'Send' },
  announceSent:  { ar: 'اتبعتت لـ', en: 'Sent to' },
  announceFailed:{ ar: 'متبعتتش لـ', en: 'not delivered to' },
  announceNoPhone:{ ar: 'من غير رقم', en: 'without a phone' },
  name:          { ar: 'اسم المريض', en: 'Patient name' },
  phone:         { ar: 'رقم الموبايل *', en: 'Mobile *' },
  phoneInvalid:  { ar: 'اكتب رقم موبايل صحيح للمريض (مثال: 01012345678)', en: 'Enter a valid phone number for the patient (e.g. 01012345678)' },
  complaint:     { ar: 'الشكوى (اختياري)', en: 'Complaint (optional)' },
  add:           { ar: 'إضافة للطابور', en: 'Add to queue' },
  cancel:        { ar: 'إلغاء', en: 'Cancel' },
  loadFailed:    { ar: 'حصل مشكلة في تحميل اليوم', en: 'Could not load today' },
  retry:         { ar: 'حاول تاني', en: 'Try again' },
  failed:        { ar: 'حصل خطأ، حاول تاني', en: 'Something went wrong, please try again' },
  unknown:       { ar: 'مريض', en: 'Patient' },
  invoice:       { ar: '💵 فاتورة', en: '💵 Invoice' },
  recordPay:     { ar: '💵 تسجيل الدفع', en: '💵 Record payment' },
};

const STATE_LABEL: Record<RowState, { ar: string; en: string; className: string }> = {
  expected:  { ar: 'منتظر وصوله', en: 'Expected', className: 'bg-slate-100 text-slate-700' },
  waiting:   { ar: 'في الانتظار', en: 'Waiting', className: 'bg-amber-100 text-amber-800' },
  called:    { ar: 'داخل الكشف', en: 'In the room', className: 'bg-indigo-100 text-indigo-700' },
  completed: { ar: 'تم الكشف', en: 'Seen', className: 'bg-emerald-100 text-emerald-700' },
  no_show:   { ar: 'لم يحضر', en: 'No-show', className: 'bg-rose-50 text-rose-700' },
  left:      { ar: 'مشي', en: 'Left', className: 'bg-rose-50 text-rose-700' },
  cancelled: { ar: 'ملغي', en: 'Cancelled', className: 'bg-gray-100 text-gray-500' },
};

const URGENCY_LABEL: Record<'urgent' | 'emergency', { ar: string; en: string; className: string }> = {
  emergency: { ar: 'طارئ', en: 'Emergency', className: 'bg-red-100 text-red-700' },
  urgent:    { ar: 'عاجل', en: 'Urgent', className: 'bg-amber-100 text-amber-800' },
};

/** Western digits in both locales, so counts, money and times read the same. */
const NUM_LOCALE: Record<Lang, string> = { ar: 'ar-EG-u-nu-latn', en: 'en-GB' };

function money(n: number, lang: Lang): string {
  return n.toLocaleString(NUM_LOCALE[lang], {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

function formatDay(date: string, lang: Lang): string {
  return new Date(`${date}T00:00:00.000Z`).toLocaleDateString(NUM_LOCALE[lang], {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export default function TodayBoard({ lang }: { lang: Lang }) {
  const isRtl = lang === 'ar';
  const t = (k: keyof typeof T) => T[k][lang];
  const view = useDoctorView();

  const [data, setData] = useState<TodayData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [bookOpen, setBookOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [announceOpen, setAnnounceOpen] = useState(false);
  const [checkinOpen, setCheckinOpen] = useState(false);
  const [announce, setAnnounce] = useState<{ text: string; audience: 'waiting' | 'all' }>({ text: '', audience: 'waiting' });
  const [walkIn, setWalkIn] = useState({ name: '', phone: '', complaint: '', typeId: '' });
  const [billing, setBilling] = useState<{ row: Row; mode: 'new' | 'pay' } | null>(null);

  // Patients who have arrived, to chime when a new one checks in or is added.
  const arrivedSeen = useRef<Set<string> | null>(null);
  const [sound, setSound] = useState(true);
  useEffect(() => {
    setSound(soundOn());
    return onSoundChange(() => setSound(soundOn()));
  }, []);

  // "I'm at": the clinic this device works at today (stage D).
  const workPlace = useWorkPlace();

  // Only the newest request may fill the screen: after a clinic switch (or on
  // first load) an older answer can arrive last, for the wrong clinic.
  const latest = useRef(0);
  const shownPlace = useRef<string | null>(null);

  const load = useCallback(async () => {
    const mine = ++latest.current;
    try {
      const res = await fetch(`/api/doctor/today?locale=${lang}${placeQuery(workPlace)}`, { cache: 'no-store' });
      const next = res.ok ? ((await res.json()) as TodayData) : null;
      if (mine !== latest.current) return;
      if (!next) {
        setLoadError(true);
        return;
      }
      // Another clinic's patients are not new arrivals: no chime for a switch.
      const nextPlace = next.work_place?.id ?? null;
      if (nextPlace !== shownPlace.current) arrivedSeen.current = null;
      shownPlace.current = nextPlace;
      const arrived = new Set(next.rows.filter((r) => r.arrived_at).map((r) => r.key));
      if (arrivedSeen.current && [...arrived].some((id) => !arrivedSeen.current!.has(id))) playChime();
      arrivedSeen.current = arrived;
      setData(next);
      setLoadError(false);
    } catch {
      if (mine === latest.current) setLoadError(true);
    } finally {
      if (mine === latest.current) setLoading(false);
    }
  }, [lang, workPlace]);

  useEffect(() => {
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  async function run(
    action: Action,
    payload: Record<string, unknown> = {},
    busyKey: string = action
  ): Promise<ActionResult | false> {
    setBusy(busyKey);
    setError('');
    try {
      const res = await fetch('/api/doctor/today', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, locale: lang, location_id: storedWorkPlace() ?? undefined, ...payload }),
      });
      const result = (await res.json()) as ActionResult;
      if (!res.ok || !result.success) {
        setError(result.error ?? t('failed'));
        return false;
      }
      await load();
      return result;
    } catch {
      setError(t('failed'));
      return false;
    } finally {
      setBusy(null);
    }
  }

  /** Open the waiting-room TV screen (a signed public link) in a new tab. */
  async function openScreen() {
    // Open synchronously so popup blockers allow it, then point it at the link.
    const win = window.open('', '_blank');
    try {
      const res = await fetch(`/api/doctor/display-link?locale=${lang}${placeQuery(workPlace)}`);
      const data = (await res.json()) as { path?: string; error?: string };
      if (!res.ok || !data.path) throw new Error(data.error);
      if (win) win.location.href = data.path;
      else window.location.href = data.path;
    } catch {
      win?.close();
      setError(t('failed'));
    }
  }

  async function submitWalkIn(e: React.FormEvent) {
    e.preventDefault();
    // The phone is what tells two patients with the same name apart.
    const phone = normalizePatientPhone(walkIn.phone);
    if (!phone) {
      setError(t('phoneInvalid'));
      return;
    }
    const ok = await run('walk_in', {
      patient_name: walkIn.name,
      patient_phone: phone,
      chief_complaint: walkIn.complaint,
      visit_type_id: walkInTypeId || undefined,
    });
    if (ok) {
      setWalkIn({ name: '', phone: '', complaint: '', typeId: '' });
      setWalkInOpen(false);
      setNotice(registeredNotice(ok));
    }
  }

  /** "Number 7 — sent to the patient" or, honestly, "tell them yourself". */
  function registeredNotice(result: ActionResult): string {
    const number = result.entry?.queue_number;
    if (number == null) return '';
    const n = number.toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-US');
    const head = `${t('queueNumberIs')} ${n}.`;
    return `${head} ${result.notification === 'sent' ? t('numberSent') : t('numberNotSent')}`;
  }

  async function sendAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    setNotice('');
    const result = await run('notify_waiting', { message: announce.text, audience: announce.audience });
    if (result) {
      const n = (v: number) => v.toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-US');
      let message = `${t('announceSent')} ${n(result.sent ?? 0)}`;
      if (result.failed) message += ` · ${t('announceFailed')} ${n(result.failed)}`;
      if (result.without_phone) message += ` · ${t('announceNoPhone')} ${n(result.without_phone)}`;
      setNotice(message);
      setAnnounceOpen(false);
      setAnnounce({ text: '', audience: 'waiting' });
    }
  }

  function markNoShow(row: Row) {
    if (!window.confirm(t('confirmNoShow'))) return;
    run('no_show', { queue_id: row.queue_id, booking_id: row.booking_id }, row.key);
  }

  if (loading) {
    return (
      <div className="animate-pulse space-y-6" dir={isRtl ? 'rtl' : 'ltr'}>
        <div className="h-8 bg-gray-200 rounded w-1/3" />
        <div className="h-28 bg-gray-100 rounded-xl" />
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-20 bg-gray-100 rounded-xl" />
          ))}
        </div>
        <div className="h-64 bg-gray-100 rounded-xl" />
      </div>
    );
  }

  if (loadError || !data) {
    return (
      <div dir={isRtl ? 'rtl' : 'ltr'}>
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-6 text-center">
          <p className="text-rose-700">{t('loadFailed')}</p>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              load();
            }}
            className="mt-4 px-4 py-2 bg-rose-600 text-white rounded-lg hover:bg-rose-700 transition-colors text-sm"
          >
            {t('retry')}
          </button>
        </div>
      </div>
    );
  }

  const { current, next: nextUp } = queueParts(data.rows);
  const emergencies = data.rows.filter((r) => r.state === 'waiting' && r.urgency === 'emergency');
  const visitTypes = data.visit_types ?? [];
  const walkInTypeId = walkIn.typeId || (visitTypes.find((v) => v.is_default) ?? visitTypes[0])?.id || '';
  const hasClinic = data.has_clinic;
  // Assistants run the front desk; the exam itself is the doctor's.
  const canExam = (view?.role ?? data.viewer_role) !== 'assistant';
  // Day totals stay with the doctor (also when the doctor previews the assistant view).
  const showTotals = canExam;

  function renderActions(row: Row) {
    const rowBusy = busy === row.key;
    return (
      <div className="flex flex-wrap gap-1.5">
        {row.state === 'expected' && row.appointment_type === 'in_person' && hasClinic && (
          <ActionButton tone="teal" disabled={busy !== null} onClick={async () => {
              const result = await run('check_in', { booking_id: row.booking_id }, row.key);
              if (result) setNotice(registeredNotice(result));
            }}>
            {t('checkIn')}
          </ActionButton>
        )}
        {row.state === 'waiting' && (
          <ActionButton tone="amber" disabled={busy !== null} onClick={() => run('call', { queue_id: row.queue_id }, row.key)}>
            {t('call')}
          </ActionButton>
        )}
        {row.state === 'called' && (
          <ActionButton
            tone="emerald"
            disabled={busy !== null}
            onClick={() => run('complete', { queue_id: row.queue_id, booking_id: row.booking_id }, row.key)}
          >
            ✓ {t('markDone')}
          </ActionButton>
        )}
        {(row.state === 'expected' || row.state === 'waiting') && (
          <ActionButton tone="red" disabled={busy !== null} onClick={() => markNoShow(row)}>
            {t('noShow')}
          </ActionButton>
        )}
        {!row.billing && (row.queue_id || row.booking_id) && ['called', 'waiting', 'completed'].includes(row.state) && (
          <ActionButton tone="teal" disabled={busy !== null} onClick={() => setBilling({ row, mode: 'new' })}>
            {t('invoice')}
          </ActionButton>
        )}
        {row.billing && !row.billing.paid && row.billing.unpaid_invoice_id && (
          <ActionButton tone="amber" disabled={busy !== null} onClick={() => setBilling({ row, mode: 'pay' })}>
            {t('recordPay')}
          </ActionButton>
        )}
        {canExam && (row.booking_id ? !['cancelled', 'no_show'].includes(row.state) : ['waiting', 'called', 'completed'].includes(row.state)) && (
          <OpenExamButton
            lang={lang}
            bookingId={row.booking_id}
            queueId={row.queue_id}
            write="prescription"
            className="px-3 py-1.5 text-xs font-medium text-teal-700 border border-teal-600 hover:bg-teal-50 rounded-lg transition-colors"
          >
            💊 {t('prescribe')}
          </OpenExamButton>
        )}
        {canExam && (row.booking_id ? row.state !== 'cancelled' : ['waiting', 'called', 'completed'].includes(row.state)) && (
          <OpenExamButton
            lang={lang}
            bookingId={row.booking_id}
            queueId={row.queue_id}
            className="px-3 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-50 rounded-lg transition-colors"
          >
            {row.state === 'called' ||
            row.state === 'waiting' ||
            (row.state === 'expected' && row.appointment_type === 'telehealth')
              ? t('openExam')
              : t('view')}
          </OpenExamButton>
        )}
        {rowBusy && <span className="text-xs text-gray-400 self-center">…</span>}
      </div>
    );
  }

  function typeBadge(row: Row) {
    return (
      <span
        className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${
          row.source === 'walk_in'
            ? 'bg-orange-50 text-orange-700'
            : row.appointment_type === 'telehealth'
              ? 'bg-purple-50 text-purple-700'
              : 'bg-blue-50 text-blue-700'
        }`}
      >
        {row.source === 'walk_in' ? t('walkInTag') : row.appointment_type === 'telehealth' ? t('online') : t('clinic')}
        {row.visit_type ? ` · ${row.visit_type.name}` : ''}
        {row.self_check_in ? ` · ✋ ${t('selfTag')}` : ''}
        {row.awaiting_payment ? ` · ⏳ ${t('awaitingPay')}` : ''}
      </span>
    );
  }

  function stateBadge(row: Row) {
    const state = STATE_LABEL[row.state];
    return <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${state.className}`}>{state[lang]}</span>;
  }

  function urgencyBadge(row: Row) {
    if (row.urgency !== 'urgent' && row.urgency !== 'emergency') return null;
    const u = URGENCY_LABEL[row.urgency];
    return <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${u.className}`}>{u[lang]}</span>;
  }

  function timeLabel(row: Row) {
    return row.appointment_datetime ? formatSlotClock(row.appointment_datetime, NUM_LOCALE[lang]) : '—';
  }

  return (
    <div className="space-y-6" dir={isRtl ? 'rtl' : 'ltr'}>
      {billing && (
        <InvoiceDialog
          row={billing.row}
          mode={billing.mode}
          lang={lang}
          fee={data.consultation_fee_egp}
          visitTypes={data.visit_types ?? []}
          onClose={() => setBilling(null)}
          onDone={async () => {
            setBilling(null);
            await load();
          }}
        />
      )}
      {/* Header */}
      <div className="relative overflow-hidden rounded-3xl bg-brand-gradient p-5 sm:p-6 text-white shadow-raised before:pointer-events-none before:absolute before:-top-16 before:end-[-3rem] before:h-48 before:w-48 before:rounded-full before:bg-white/10 before:content-['']">
        <div aria-hidden className="pointer-events-none absolute -top-20 end-[-4rem] h-56 w-56 rounded-full bg-white/10" />
        <div aria-hidden className="pointer-events-none absolute -bottom-24 start-10 h-44 w-44 rounded-full bg-white/10" />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold"><span aria-hidden>🩺</span>{t('title')}</h1>
          <p className="text-sm text-white/85 mt-1">
            {formatDay(data.date, lang)}
            {data.several_places && data.work_place && (
              <span className="ms-2 inline-flex items-center rounded-full bg-white/20 px-2 py-0.5 text-xs font-semibold text-white">
                📍 {lang === 'en' ? data.work_place.name_en || data.work_place.name_ar : data.work_place.name_ar}
              </span>
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={load}
            className="px-4 py-2 rounded-xl bg-white/15 ring-1 ring-inset ring-white/25 text-sm font-medium text-white hover:bg-white/25 transition-colors"
          >
            {t('refresh')}
          </button>
          {/* Not tied to a linked clinic: an independent doctor books too. */}
          <button
            type="button"
            onClick={() => {
              setNotice('');
              setBookOpen((v) => !v);
            }}
            className="px-4 py-2 rounded-xl bg-white text-sm font-semibold text-teal-700 shadow-sm hover:bg-teal-50 transition-colors"
          >
            {t('bookAppt')}
          </button>
          {data.has_clinic && (
            <>
              <button
                type="button"
                onClick={openScreen}
                className="px-4 py-2 rounded-xl bg-white/15 ring-1 ring-inset ring-white/25 text-sm font-medium text-white hover:bg-white/25 transition-colors"
              >
                📺 {t('screen')}
              </button>
              <Link
                href={`/${lang}/doctor/screen`}
                className="px-4 py-2 rounded-xl bg-white/15 ring-1 ring-inset ring-white/25 text-sm font-medium text-white hover:bg-white/25 transition-colors"
              >
                🖥️ {t('deskScreen')}
              </Link>
              <button
                type="button"
                onClick={() => setCheckinOpen(true)}
                className="px-4 py-2 rounded-xl bg-white/15 ring-1 ring-inset ring-white/25 text-sm font-medium text-white hover:bg-white/25 transition-colors"
              >
                🎫 {t('selfCheckIn')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setNotice('');
                  setAnnounceOpen((v) => !v);
                }}
                className="px-4 py-2 rounded-xl bg-white/15 ring-1 ring-inset ring-white/25 text-sm font-medium text-white hover:bg-white/25 transition-colors"
              >
                📢 {t('announce')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSoundOn(!sound);
                  if (!sound) playChime(true);
                }}
                aria-pressed={sound}
                title={t(sound ? 'soundOnHint' : 'soundOffHint')}
                className="px-4 py-2 rounded-xl bg-white/15 ring-1 ring-inset ring-white/25 text-sm font-medium text-white hover:bg-white/25 transition-colors"
              >
                {sound ? '🔔' : '🔕'} {t(sound ? 'soundOn' : 'soundOff')}
              </button>
              <button
                type="button"
                onClick={() => setWalkInOpen((v) => !v)}
                className="px-4 py-2 rounded-xl bg-white text-sm font-semibold text-teal-700 shadow-sm hover:bg-teal-50 transition-colors"
              >
                {t('addWalkIn')}
              </button>
            </>
          )}
        </div>
        </div>
      </div>

      {checkinOpen && (
        <SelfCheckInDialog lang={lang} doctorName={data.doctor_name_ar || null} onClose={() => setCheckinOpen(false)} />
      )}

      {error && <div className="bg-rose-50 text-rose-700 text-sm rounded-lg p-3">{error}</div>}
      {notice && <div className="bg-green-50 text-green-800 text-sm rounded-lg p-3">{notice}</div>}

      {/* Message everyone who is waiting (doctor running late, …) */}
      {announceOpen && data.has_clinic && (
        <form onSubmit={sendAnnouncement} className="bg-white rounded-2xl shadow-card p-4 space-y-3 animate-rise">
          <div>
            <h2 className="text-sm font-semibold text-navy">{t('announceTitle')}</h2>
            <p className="text-xs text-gray-500 mt-0.5">{t('announceHint')}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {(['announceLate15', 'announceLate30', 'announceLate60', 'announceStarted', 'announceTurnSoon', 'announceCancelled'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setAnnounce((a) => ({ ...a, text: t(k) }))}
                className="px-3 py-1.5 rounded-full border border-gray-200 text-xs text-gray-700 hover:bg-gray-50"
              >
                {t(k)}
              </button>
            ))}
          </div>
          <textarea
            value={announce.text}
            onChange={(e) => setAnnounce((a) => ({ ...a, text: e.target.value }))}
            maxLength={300}
            rows={3}
            required
            placeholder={t('announcePlaceholder')}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-teal-600 focus:outline-none"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-4 text-sm text-gray-700">
              {(['waiting', 'all'] as const).map((a) => (
                <label key={a} className="flex items-center gap-1.5">
                  <input
                    type="radio"
                    name="announce-audience"
                    checked={announce.audience === a}
                    onChange={() => setAnnounce((s) => ({ ...s, audience: a }))}
                  />
                  {t(a === 'waiting' ? 'announceWaiting' : 'announceAll')}
                </label>
              ))}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setAnnounceOpen(false)}
                className="px-4 py-2 border border-gray-300 rounded-lg text-sm text-gray-700 hover:bg-gray-50"
              >
                {t('cancel')}
              </button>
              <button
                type="submit"
                disabled={busy !== null || announce.text.trim().length < 3}
                className="px-4 py-2 bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white rounded-lg text-sm font-semibold"
              >
                {t('announceSend')}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Book a later appointment for a patient */}
      {bookOpen && (
        <BookAppointmentForm
          lang={lang}
          canManageSlots={(view?.role ?? data.viewer_role) !== 'assistant'}
          onClose={() => setBookOpen(false)}
          onBooked={async (message) => {
            setBookOpen(false);
            setNotice(message);
            await load();
          }}
        />
      )}

      {!data.has_clinic && (
        <div className="bg-teal-50 border border-teal-200 rounded-xl p-4 text-sm text-teal-800 flex flex-wrap items-center justify-between gap-3">
          <span>{t('noClinic')}</span>
          <Link href={`/${lang}/doctor/settings?tab=clinic`} className="font-semibold text-teal-700 hover:underline">
            {t('settings')}
          </Link>
        </div>
      )}

      {/* Walk-in form */}
      {walkInOpen && data.has_clinic && (
        <form
          onSubmit={submitWalkIn}
          className={`bg-white rounded-xl border border-gray-200 p-4 grid grid-cols-1 gap-3 items-end ${
            visitTypes.length > 0 ? 'sm:grid-cols-5' : 'sm:grid-cols-4'
          }`}
        >
          <input
            value={walkIn.name}
            onChange={(e) => setWalkIn({ ...walkIn, name: e.target.value })}
            placeholder={t('name')}
            required
            className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
          <input
            value={walkIn.phone}
            onChange={(e) => setWalkIn({ ...walkIn, phone: e.target.value })}
            placeholder={t('phone')}
            inputMode="tel"
            required
            dir="ltr"
            className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
          <ChoiceInput
            kind="complaint"
            side={lang}
            lang={lang}
            value={walkIn.complaint}
            onChange={(v) => setWalkIn({ ...walkIn, complaint: v })}
            placeholder={t('complaint')}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
          {visitTypes.length > 0 && (
            <select
              value={walkInTypeId}
              onChange={(e) => setWalkIn({ ...walkIn, typeId: e.target.value })}
              aria-label={t('visitType')}
              className="border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
            >
              {visitTypes.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                  {v.price_egp != null ? ` — ${money(v.price_egp, lang)} ${t('egp')}` : ''}
                </option>
              ))}
            </select>
          )}
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={busy !== null}
              className="flex-1 px-4 py-2 bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white rounded-lg text-sm font-medium transition-colors"
            >
              {t('add')}
            </button>
            <button
              type="button"
              onClick={() => setWalkInOpen(false)}
              className="px-4 py-2 border border-gray-300 rounded-lg text-sm text-gray-600 hover:bg-gray-50 transition-colors"
            >
              {t('cancel')}
            </button>
          </div>
        </form>
      )}

      {/* The queue keeps its order: whoever is at the desk decides to call them first. */}
      {emergencies.map((row) => (
        <div key={row.key} role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-red-300 bg-red-50 p-4">
          <div className="min-w-0">
            <p className="text-sm font-bold text-red-800">🚨 {t('emergencyWaiting')}</p>
            <p className="mt-1 text-sm text-red-900">
              #{row.queue_number} · <bdi className="font-semibold">{row.patient_name ?? t('unknown')}</bdi>
              {row.chief_complaint && <> · <bdi>{row.chief_complaint}</bdi></>}
            </p>
          </div>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => run('call', { queue_id: row.queue_id }, row.key)}
            className="rounded-xl bg-red-700 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-red-800 disabled:opacity-50"
          >
            {t('callNow')}
          </button>
        </div>
      ))}

      {/* Current patient, who is next, and the buttons that move the queue */}
      {hasClinic && (
        <NowSeeingCard
          lang={lang}
          current={current}
          next={nextUp}
          waitingCount={data.stats.waiting}
          canExam={canExam}
          busy={busy !== null}
          onDone={(p) => run('complete', { queue_id: p.queue_id, booking_id: p.booking_id }, p.key)}
          onCallNext={() => run('call_next')}
        />
      )}

      {/* Stats */}
      <div className={`grid grid-cols-2 sm:grid-cols-4 gap-3 ${showTotals ? 'lg:grid-cols-7' : 'lg:grid-cols-5'}`}>
        <Stat bar="bg-navy" label={t('statTotal')} value={String(data.stats.total)} accent="text-navy" />
        <Stat bar="bg-slate-400" label={t('statExpected')} value={String(data.stats.expected)} accent="text-slate-600" />
        <Stat bar="bg-amber-400" label={t('statWaiting')} value={String(data.stats.waiting)} accent="text-amber-600" />
        <Stat bar="bg-emerald-400" label={t('statDone')} value={String(data.stats.completed)} accent="text-emerald-600" />
        <Stat bar="bg-rose-400" label={t('statNoShow')} value={String(data.stats.no_show)} accent="text-rose-600" />
        {showTotals && data.stats.collected !== null && data.stats.outstanding !== null && (
          <>
            <Stat label={`${t('collected')} (${t('egp')})`} value={money(data.stats.collected, lang)} accent="text-teal-700" bar="bg-teal-400" />
            <Stat label={`${t('outstanding')} (${t('egp')})`} value={money(data.stats.outstanding, lang)} accent="text-coral-600" bar="bg-coral-400" />
          </>
        )}
      </div>

      {/* Day list */}
      {data.rows.length === 0 ? (
        <div className="bg-white rounded-2xl shadow-card p-12 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-teal-100 text-3xl">📋</div>
          <p className="text-gray-600 text-lg mb-2">{t('empty')}</p>
          <p className="text-sm text-gray-400">{t('emptyHint')}</p>
        </div>
      ) : (
        <>
        {/* Cards on small screens, so actions never scroll out of view */}
        <div className="md:hidden space-y-3">
          {data.rows.map((row) => {
            const finished = ['completed', 'no_show', 'left', 'cancelled'].includes(row.state);
            return (
              <div
                key={row.key}
                className={`rounded-2xl p-4 space-y-3 ${
                  row.state === 'called' ? 'bg-amber-50 ring-2 ring-amber-200 shadow-card' : finished ? 'bg-gray-50 ring-1 ring-gray-200' : 'bg-white shadow-card'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-medium text-gray-900">
                      {row.queue_number != null && <span className="text-gray-500">#{row.queue_number} · </span>}
                      {row.patient_name ?? t('unknown')}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1 text-xs text-gray-500">
                      <span>{timeLabel(row)}</span>
                      {typeBadge(row)}
                      {urgencyBadge(row)}
                    </div>
                    {row.chief_complaint && <div className="text-xs text-gray-500 mt-1 line-clamp-2">{row.chief_complaint}</div>}
                  </div>
                  <div className="shrink-0">{stateBadge(row)}</div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <AmountCell row={row} fee={row.visit_type?.price_egp ?? data.consultation_fee_egp} lang={lang} t={t} />
                  {renderActions(row)}
                </div>
              </div>
            );
          })}
        </div>

        <div className="hidden md:block bg-white rounded-2xl shadow-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-teal-50/70 border-b border-teal-100 text-teal-900">
                  {(['colNo', 'colPatient', 'colTime', 'colType', 'colAmount', 'colStatus', 'colActions'] as const).map((k) => (
                    <th key={k} className="text-start px-4 py-3 font-semibold whitespace-nowrap">
                      {t(k)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {data.rows.map((row) => {
                  const finished = ['completed', 'no_show', 'left', 'cancelled'].includes(row.state);
                  return (
                    <tr
                      key={row.key}
                      className={`${row.state === 'called' ? 'bg-amber-50' : finished ? 'bg-gray-50/50 text-gray-500' : ''}`}
                    >
                      <td className="px-4 py-3 font-semibold text-gray-500 whitespace-nowrap">
                        {row.queue_number != null ? `#${row.queue_number}` : '—'}
                      </td>
                      <td className="px-4 py-3 min-w-[180px]">
                        <div className="font-medium text-gray-900">{row.patient_name ?? t('unknown')}</div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                          {row.patient_phone && (
                            <span className="text-xs text-gray-500 font-mono" dir="ltr">
                              {row.patient_phone}
                            </span>
                          )}
                          {urgencyBadge(row)}
                        </div>
                        {row.chief_complaint && (
                          <div className="text-xs text-gray-500 mt-0.5 line-clamp-1">{row.chief_complaint}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-gray-700">
                        {timeLabel(row)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">{typeBadge(row)}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <AmountCell row={row} fee={row.visit_type?.price_egp ?? data.consultation_fee_egp} lang={lang} t={t} />
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">{stateBadge(row)}</td>
                      <td className="px-4 py-3">{renderActions(row)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
        </>
      )}
    </div>
  );
}

const METHODS: { value: string; ar: string; en: string }[] = [
  { value: 'cash', ar: 'نقدي', en: 'Cash' },
  { value: 'card', ar: 'كارت', en: 'Card' },
  { value: 'insurance', ar: 'تأمين', en: 'Insurance' },
  { value: 'partial_insurance', ar: 'تأمين جزئي', en: 'Partial insurance' },
  { value: 'bank_transfer', ar: 'تحويل', en: 'Transfer' },
];

const INV = {
  newTitle:   { ar: 'فاتورة جديدة', en: 'New invoice' },
  payTitle:   { ar: 'تسجيل الدفع', en: 'Record payment' },
  item:       { ar: 'البند', en: 'Item' },
  qty:        { ar: 'العدد', en: 'Qty' },
  price:      { ar: 'السعر', en: 'Price' },
  priceList:  { ar: 'قايمة أسعارك', en: 'Your price list' },
  addItem:    { ar: '+ بند', en: '+ Line' },
  consult:    { ar: 'كشف طبي', en: 'Consultation' },
  visitType:  { ar: 'نوع الكشف', en: 'Visit type' },
  subtotal:   { ar: 'الإجمالي', en: 'Subtotal' },
  discount:   { ar: 'خصم', en: 'Discount' },
  insurance:  { ar: 'على التأمين', en: 'Insurance covers' },
  pays:       { ar: 'المريض يدفع', en: 'Patient pays' },
  method:     { ar: 'طريقة الدفع', en: 'Payment method' },
  paidNow:    { ar: 'تم الدفع دلوقتي', en: 'Paid now' },
  save:       { ar: 'حفظ الفاتورة', en: 'Save invoice' },
  confirmPay: { ar: 'تأكيد الدفع', en: 'Confirm payment' },
  amountDue:  { ar: 'المبلغ المطلوب', en: 'Amount due' },
  cancel:     { ar: 'إلغاء', en: 'Cancel' },
  egp:        { ar: 'ج.م', en: 'EGP' },
  tooMuch:    { ar: 'الخصم والتأمين أكبر من الإجمالي', en: 'Discount plus insurance exceeds the subtotal' },
  insurer:    { ar: 'شركة التأمين', en: 'Insurer' },
  noInsurer:  { ar: '— اختار الشركة —', en: '— Pick the insurer —' },
  agreedNote: { ar: 'سعر الكشف هو السعر المتفق عليه مع الشركة.', en: 'The visit is at the price agreed with this insurer.' },
  discountNote: { ar: 'الخصم هو خصم التعاقد مع الشركة.', en: 'The discount is this insurer\'s contract discount.' },
  claimRef:   { ar: 'رقم الموافقة (اختياري)', en: 'Approval no. (optional)' },
  noInsurers: { ar: 'ضيف شركات التأمين من صفحة التأمين عشان تتابع التحصيل منها.', en: 'Add your insurers on the Insurance page to track what they pay.' },
  failed:     { ar: 'حصل خطأ، حاول تاني', en: 'Something went wrong, please try again' },
};

/** An insurer on the invoice form, with its contract (migration 109). */
interface InsurerOption {
  id: string;
  name: string;
  coverage_pct: number | null;
  discount_pct?: number | null;
  prices?: Record<string, number>;
}

interface DraftItem {
  description: string;
  qty: string;
  price: string;
}

/** Bill a patient (new invoice) or record payment for their open one. */
function InvoiceDialog({
  row,
  mode,
  lang,
  fee,
  visitTypes,
  onClose,
  onDone,
}: {
  row: Row;
  mode: 'new' | 'pay';
  lang: Lang;
  fee: number | null;
  visitTypes: VisitTypeOption[];
  onClose: () => void;
  onDone: () => void;
}) {
  const t = (k: keyof typeof INV) => INV[k][lang];
  // The visit's own type first, else the doctor's default; its price beats the flat fee.
  const initialType =
    visitTypes.find((v) => v.id === row.visit_type?.id) ?? visitTypes.find((v) => v.is_default) ?? visitTypes[0] ?? null;
  const lineFor = (type: VisitTypeOption | null): DraftItem => {
    const price = type?.price_egp ?? fee;
    return { description: type?.name ?? INV.consult[lang], qty: '1', price: price != null ? String(price) : '' };
  };
  const [typeId, setTypeId] = useState(initialType?.id ?? '');
  const [items, setItems] = useState<DraftItem[]>([lineFor(initialType)]);

  function pickType(id: string) {
    setTypeId(id);
    const type = visitTypes.find((v) => v.id === id) ?? null;
    // Only the first line follows the type; extra lines stay as typed.
    const next = [lineFor(type), ...items.slice(1)];
    setItems(next);
    if (insurerId) applyContract(insurerId, id, next);
  }
  // The doctor's saved price list (exam page): picking an item brings its price.
  const [priced, setPriced] = useState<{ name: string; price_egp: number }[]>([]);
  useEffect(() => {
    let alive = true;
    fetch(`/api/doctor/price-items?locale=${lang}`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => alive && Array.isArray(body?.items) && setPriced(body.items))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [lang]);
  const priceChoices = {
    title: INV.priceList[lang],
    choices: priced.map((p) => ({ ar: p.name, en: '', hint: `${money(p.price_egp, lang)} ${INV.egp[lang]}` })),
  };
  const [discount, setDiscount] = useState('');
  const [insurance, setInsurance] = useState('');
  const [insurerId, setInsurerId] = useState('');
  const [claimRef, setClaimRef] = useState('');
  const [insurers, setInsurers] = useState<InsurerOption[] | null>(null);
  // The price the visit line had before a contract price replaced it.
  const [contract, setContract] = useState<{ agreed: boolean; discount: number } | null>(null);

  // The doctor's insurers (migration 088), so the insurance share has someone to chase.
  useEffect(() => {
    if (mode !== 'new') return;
    let live = true;
    fetch(`/api/doctor/insurers?active=1&locale=${lang}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { available?: boolean; insurers?: InsurerOption[] } | null) => {
        if (live) setInsurers(j?.available ? (j.insurers ?? []) : null);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [mode, lang]);

  /**
   * Prices the invoice by the insurer's contract (migration 109): the agreed
   * price of the visit type on the first line, else the contract discount.
   */
  function applyContract(id: string, type: string, lines: DraftItem[]) {
    const insurer = insurers?.find((i) => i.id === id) ?? null;
    const own = visitTypes.find((v) => v.id === type)?.price_egp ?? fee ?? n(lines[0]?.price ?? '');
    const others = lines.slice(1).reduce((sum, i) => sum + n(i.qty) * n(i.price), 0);
    const terms = insurer ? { discount_pct: insurer.discount_pct ?? null, prices: insurer.prices ?? {} } : null;
    const priced = insurerPricing(terms, type || null, own, others);
    const hasContract = !!terms && (priced.agreed || priced.discount > 0);
    // Without a contract the form is left alone, unless one was applied before.
    if (!hasContract && !contract) return;
    const next = lines.map((line, at) => (at === 0 ? { ...line, qty: '1', price: String(priced.visit_price) } : line));
    setItems(next);
    setDiscount(priced.discount > 0 ? String(priced.discount) : '');
    setContract(hasContract ? { agreed: priced.agreed, discount: priced.discount } : null);
    const pct = insurer?.coverage_pct;
    if (pct) {
      const net = Math.max(0, next.reduce((sum, i) => sum + n(i.qty) * n(i.price), 0) - priced.discount);
      setInsurance(String(Math.round(net * pct) / 100));
    }
  }

  function pickInsurer(id: string) {
    setInsurerId(id);
    const insurer = insurers?.find((i) => i.id === id);
    if (contract || insurer?.discount_pct || Object.keys(insurer?.prices ?? {}).length > 0) {
      applyContract(id, typeId, items);
      return;
    }
    const pct = insurer?.coverage_pct;
    // The insurer's usual coverage fills an empty share; a typed share is kept.
    if (pct && !insurance.trim()) {
      const net = Math.max(0, items.reduce((sum, i) => sum + n(i.qty) * n(i.price), 0) - n(discount));
      setInsurance(String(Math.round(net * pct) / 100));
    }
  }
  const [method, setMethod] = useState('cash');
  const [paidNow, setPaidNow] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const n = (v: string) => {
    const x = parseFloat(v);
    return Number.isFinite(x) && x >= 0 ? x : 0;
  };
  const subtotal = items.reduce((sum, i) => sum + n(i.qty) * n(i.price), 0);
  const pays = subtotal - n(discount) - n(insurance);
  const invalid = pays < 0;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (mode === 'new' && invalid) {
      setError(t('tooMuch'));
      return;
    }
    setSaving(true);
    setError('');
    try {
      const res =
        mode === 'new'
          ? await fetch('/api/doctor/invoices', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                queue_id: row.queue_id,
                booking_id: row.booking_id,
                visit_type_id: typeId || undefined,
                line_items: items.map((i) => ({
                  description: i.description.trim(),
                  qty: Math.floor(n(i.qty)),
                  unit_price_egp: n(i.price),
                })),
                discount_egp: n(discount),
                insurance_covered: n(insurance),
                insurer_id: n(insurance) > 0 && insurerId ? insurerId : undefined,
                insurance_claim_ref: n(insurance) > 0 && claimRef.trim() ? claimRef.trim() : undefined,
                payment_method: method,
                paid: paidNow,
                locale: lang,
              }),
            })
          : await fetch(`/api/doctor/invoices/${row.billing?.unpaid_invoice_id}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ paid: true, payment_method: method, locale: lang }),
            });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? t('failed'));
        return;
      }
      onDone();
    } catch {
      setError(t('failed'));
    } finally {
      setSaving(false);
    }
  }

  const field =
    'w-full border border-gray-300 rounded-lg px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500';

  return (
    <div className="fixed inset-0 z-50 bg-teal-950/40 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={onClose}>
      <form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl p-5 space-y-4 max-h-[90vh] overflow-y-auto"
      >
        <div>
          <h3 className="text-lg font-bold text-navy">{mode === 'new' ? t('newTitle') : t('payTitle')}</h3>
          <p className="text-sm text-gray-500">
            {row.queue_number != null ? `#${row.queue_number} · ` : ''}
            {row.patient_name ?? ''}
          </p>
        </div>

        {mode === 'new' ? (
          <>
            {visitTypes.length > 0 && (
              <label className="block text-sm">
                <span className="block text-xs text-gray-500 mb-1">{t('visitType')}</span>
                <select value={typeId} onChange={(e) => pickType(e.target.value)} className={`${field} bg-white`}>
                  {visitTypes.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                      {v.price_egp != null ? ` — ${money(v.price_egp, lang)} ${t('egp')}` : ''}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="space-y-2">
              <div className="grid grid-cols-[1fr_4rem_6rem_1.5rem] gap-2 text-xs text-gray-500">
                <span>{t('item')}</span>
                <span>{t('qty')}</span>
                <span>{t('price')}</span>
                <span />
              </div>
              {items.map((item, i) => (
                <div key={i} className="grid grid-cols-[1fr_4rem_6rem_1.5rem] gap-2 items-center">
                  <ChoiceInput
                    kind="invoice_item"
                    side={lang}
                    lang={lang}
                    value={item.description}
                    onChange={(v) => setItems((prev) => prev.map((x, j) => (j === i ? { ...x, description: v } : x)))}
                    onPick={(c) => {
                      const price = priced.find((p) => p.name === c.ar)?.price_egp;
                      if (price != null) setItems((prev) => prev.map((x, j) => (j === i ? { ...x, price: String(price) } : x)));
                    }}
                    suggested={priceChoices}
                    required
                    className={field}
                  />
                  <input
                    value={item.qty}
                    onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))}
                    inputMode="numeric"
                    required
                    dir="ltr"
                    className={field}
                  />
                  <input
                    value={item.price}
                    onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))}
                    inputMode="decimal"
                    required
                    dir="ltr"
                    className={field}
                  />
                  {items.length > 1 ? (
                    <button
                      type="button"
                      onClick={() => setItems(items.filter((_, j) => j !== i))}
                      className="text-gray-400 hover:text-rose-600"
                      aria-label="×"
                    >
                      ×
                    </button>
                  ) : (
                    <span />
                  )}
                </div>
              ))}
              <button
                type="button"
                onClick={() => setItems([...items, { description: '', qty: '1', price: '' }])}
                className="text-xs font-medium text-teal-700 hover:underline"
              >
                {t('addItem')}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs text-gray-600 space-y-1">
                <span>{t('discount')}</span>
                <input value={discount} onChange={(e) => setDiscount(e.target.value)} inputMode="decimal" dir="ltr" className={field} />
              </label>
              <label className="text-xs text-gray-600 space-y-1">
                <span>{t('insurance')}</span>
                <input value={insurance} onChange={(e) => setInsurance(e.target.value)} inputMode="decimal" dir="ltr" className={field} />
              </label>
            </div>

            {insurers && (n(insurance) > 0 || insurerId || method === 'insurance' || method === 'partial_insurance') && (
              insurers.length > 0 ? (
                <div className="grid grid-cols-2 gap-3">
                  <label className="text-xs text-gray-600 space-y-1">
                    <span>{t('insurer')}</span>
                    <select value={insurerId} onChange={(e) => pickInsurer(e.target.value)} className={`${field} bg-white`}>
                      <option value="">{t('noInsurer')}</option>
                      {insurers.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.name}
                          {i.coverage_pct ? ` — ${i.coverage_pct}%` : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-xs text-gray-600 space-y-1">
                    <span>{t('claimRef')}</span>
                    <input value={claimRef} onChange={(e) => setClaimRef(e.target.value)} maxLength={60} dir="ltr" className={field} />
                  </label>
                </div>
              ) : (
                <p className="text-xs text-gray-500">{t('noInsurers')}</p>
              )
            )}
            {contract && insurerId && (
              <p className="text-xs text-teal-700">
                {[contract.agreed ? t('agreedNote') : null, contract.discount > 0 ? t('discountNote') : null].filter(Boolean).join(' ')}
              </p>
            )}

            <div className="rounded-lg bg-gray-50 p-3 text-sm space-y-1">
              <div className="flex justify-between text-gray-600">
                <span>{t('subtotal')}</span>
                <span>{money(subtotal, lang)} {t('egp')}</span>
              </div>
              <div className={`flex justify-between font-bold ${invalid ? 'text-rose-600' : 'text-navy'}`}>
                <span>{t('pays')}</span>
                <span>{money(Math.max(pays, 0), lang)} {t('egp')}</span>
              </div>
            </div>
          </>
        ) : (
          <div className="rounded-lg bg-gray-50 p-3 text-sm flex justify-between font-bold text-navy">
            <span>{t('amountDue')}</span>
            <span>{money(row.billing?.patient_pays ?? 0, lang)} {t('egp')}</span>
          </div>
        )}

        <label className="block text-xs text-gray-600 space-y-1">
          <span>{t('method')}</span>
          <select value={method} onChange={(e) => setMethod(e.target.value)} className={field}>
            {METHODS.map((m) => (
              <option key={m.value} value={m.value}>
                {m[lang]}
              </option>
            ))}
          </select>
        </label>

        {mode === 'new' && (
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={paidNow} onChange={(e) => setPaidNow(e.target.checked)} className="w-4 h-4 accent-teal-600" />
            {t('paidNow')}
          </label>
        )}

        {error && <p className="text-sm text-rose-600">{error}</p>}

        <div className="flex gap-2">
          <button
            type="submit"
            disabled={saving || (mode === 'new' && invalid)}
            className="flex-1 px-4 py-2.5 bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white rounded-lg text-sm font-semibold"
          >
            {mode === 'new' ? t('save') : t('confirmPay')}
          </button>
          <button type="button" onClick={onClose} className="px-4 py-2.5 border border-gray-300 rounded-lg text-sm text-gray-600">
            {t('cancel')}
          </button>
        </div>
      </form>
    </div>
  );
}

function Stat({ label, value, accent, bar }: { label: string; value: string; accent: string; bar: string }) {
  return (
    <div className="relative overflow-hidden bg-white rounded-2xl shadow-card p-4 text-center transition-shadow hover:shadow-raised">
      <span aria-hidden className={`absolute inset-x-0 top-0 h-1 ${bar}`} />
      <p className={`text-2xl font-bold ${accent}`}>{value}</p>
      <p className="text-xs text-gray-500 mt-1">{label}</p>
    </div>
  );
}

const TONES: Record<'teal' | 'amber' | 'emerald' | 'red', string> = {
  teal: 'bg-teal-600 hover:bg-teal-700 text-white',
  amber: 'bg-amber-100 hover:bg-amber-200 text-amber-800',
  emerald: 'bg-emerald-600 hover:bg-emerald-700 text-white',
  red: 'bg-white border border-rose-200 hover:bg-rose-50 text-rose-700',
};

function ActionButton({
  tone,
  disabled,
  onClick,
  children,
}: {
  tone: keyof typeof TONES;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${TONES[tone]}`}
    >
      {children}
    </button>
  );
}

function AmountCell({
  row,
  fee,
  lang,
  t,
}: {
  row: Row;
  fee: number | null;
  lang: Lang;
  t: (k: keyof typeof T) => string;
}) {
  if (row.billing) {
    const b = row.billing;
    return (
      <div className="space-y-0.5">
        <div>
          <span className="font-semibold text-gray-900">{money(b.patient_pays, lang)}</span>
          {b.total !== b.patient_pays && (
            <span className="text-gray-400"> / {money(b.total, lang)}</span>
          )}
          <span className="text-xs text-gray-500"> {t('egp')}</span>
        </div>
        {b.insurance > 0 && (
          <div className="text-[11px] text-cyan-700">
            {t('insuranceShare')}: {money(b.insurance, lang)}
          </div>
        )}
        <div className={`text-[11px] font-medium ${b.paid ? 'text-emerald-600' : 'text-orange-600'}`}>
          {b.paid ? `✓ ${t('paid')}` : t('unpaid')}
        </div>
        {(b.invoice_ids ?? []).map((id) => (
          <a
            key={id}
            href={`/${lang}/doctor/invoice/${id}`}
            target="_blank"
            rel="noopener"
            className="block text-[11px] font-medium text-teal-600 hover:underline"
          >
            🖨 {t('printReceipt')}
          </a>
        ))}
      </div>
    );
  }
  if (fee != null && (row.state === 'expected' || row.state === 'waiting' || row.state === 'called')) {
    return (
      <span className="text-xs text-gray-400">
        {t('fee')}: {money(fee, lang)} {t('egp')}
      </span>
    );
  }
  return <span className="text-gray-400">—</span>;
}
