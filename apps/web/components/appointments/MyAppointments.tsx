'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { formatSlotClock } from '@/lib/slots';
import { PATIENT_CANCEL_REASONS, cancelReasonLabel } from '@triaji/shared/constants/cancellation';

type Lang = 'ar' | 'en';

interface PatientBooking {
  id: string;
  doctor_id: string | null;
  appointment_datetime: string;
  duration_minutes: number;
  status: string;
  appointment_type: string;
  cancelled_by: string | null;
  cancellation_reason: string | null;
  doctor_name_ar: string;
  doctor_title_ar: string;
  specialty_ar: string;
  specialty_en: string;
  clinic_name_ar: string;
  clinic_name_en: string;
  clinic_address_ar: string;
  clinic_phone: string;
  /** Google Maps link to the booked clinic, when it has a pin. */
  map_url?: string | null;
  is_upcoming: boolean;
  paid_online: boolean;
  /** Pending because it still has to be paid online. */
  awaiting_payment: boolean;
  cancel_block: 'status' | 'past' | 'paid' | null;
}

const COPY = {
  ar: {
    title: 'مواعيدي',
    awaitingPayment: 'في انتظار الدفع',
    history: 'سجلّي',
    messages: '💬 رسائلي',
    messageDoctor: '💬 راسل الدكتور',
    newBooking: 'فرز وحجز',
    bookDoctor: 'احجز عند دكتور',
    signOut: 'خروج',
    loading: 'جاري التحميل…',
    loadError: 'تعذّر تحميل المواعيد. حاول تاني.',
    retry: 'إعادة المحاولة',
    upcoming: 'المواعيد الجاية',
    past: 'مواعيد سابقة',
    noUpcoming: 'مفيش مواعيد جاية.',
    noUpcomingCta: 'ابدأ حجز جديد',
    online: 'كشف أونلاين',
    map: 'افتح على الخريطة',
    inPerson: 'كشف في العيادة',
    cancel: 'إلغاء الحجز',
    confirmQuestion: 'إيه سبب الإلغاء؟',
    notePlaceholder: 'تحب تضيف حاجة؟ (اختياري)',
    cancelledByClinic: 'اتلغى من العيادة',
    cancelledByYou: 'إنت لغيته',
    noShowNote: 'اتسجّل إنك مجيتش في الميعاد ده.',
    confirmYes: 'أيوه، الغِ الحجز',
    confirmNo: 'رجوع',
    cancelling: 'جاري الإلغاء…',
    cancelled: 'تم إلغاء الحجز.',
    cancelError: 'تعذّر إلغاء الحجز، حاول تاني.',
    paidNote: 'الحجز مدفوع أونلاين. عشان تلغيه كلّم العيادة',
    call: 'اتصل بالعيادة',
    status: {
      pending: 'في انتظار التأكيد',
      confirmed: 'مؤكد',
      cancelled: 'ملغي',
      completed: 'تم',
      no_show: 'لم يحضر',
    } as Record<string, string>,
  },
  en: {
    title: 'My appointments',
    awaitingPayment: 'Awaiting payment',
    history: 'My history',
    messages: '💬 Messages',
    messageDoctor: '💬 Message the doctor',
    newBooking: 'Triage & book',
    bookDoctor: 'Book a doctor',
    signOut: 'Sign out',
    loading: 'Loading…',
    loadError: 'Could not load your appointments. Please try again.',
    retry: 'Retry',
    upcoming: 'Upcoming',
    past: 'Past appointments',
    noUpcoming: 'You have no upcoming appointments.',
    noUpcomingCta: 'Start a new booking',
    online: 'Online visit',
    map: 'Open in maps',
    inPerson: 'Clinic visit',
    cancel: 'Cancel booking',
    confirmQuestion: 'Why are you cancelling?',
    notePlaceholder: 'Anything to add? (optional)',
    cancelledByClinic: 'Cancelled by the clinic',
    cancelledByYou: 'You cancelled it',
    noShowNote: 'Recorded as not attended.',
    confirmYes: 'Yes, cancel it',
    confirmNo: 'Go back',
    cancelling: 'Cancelling…',
    cancelled: 'Booking cancelled.',
    cancelError: 'Could not cancel the booking. Please try again.',
    paidNote: 'This booking was paid online. To cancel it, call the clinic',
    call: 'Call the clinic',
    status: {
      pending: 'Awaiting confirmation',
      confirmed: 'Confirmed',
      cancelled: 'Cancelled',
      completed: 'Completed',
      no_show: 'No-show',
    } as Record<string, string>,
  },
} as const;

const STATUS_STYLE: Record<string, string> = {
  pending: 'bg-amber-100 text-amber-800',
  confirmed: 'bg-teal-100 text-teal-800',
  cancelled: 'bg-gray-200 text-gray-600',
  completed: 'bg-emerald-100 text-emerald-800',
  no_show: 'bg-rose-100 text-rose-700',
};

export default function MyAppointments({ lang }: { lang: Lang }) {
  const router = useRouter();
  const c = COPY[lang];
  const locale = lang === 'ar' ? 'ar-EG' : 'en-GB';
  const isRtl = lang === 'ar';

  const [bookings, setBookings] = useState<PatientBooking[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      const res = await fetch('/api/patient/bookings', { cache: 'no-store' });
      if (res.status === 401) {
        router.push(`/${lang}/login`);
        return;
      }
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as { bookings: PatientBooking[] };
      setBookings(data.bookings ?? []);
    } catch {
      setLoadFailed(true);
    }
  }, [lang, router]);

  useEffect(() => {
    void load();
  }, [load]);

  const cancel = async (id: string) => {
    setCancellingId(id);
    setNotice(null);
    try {
      const res = await fetch(`/api/booking/${id}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason, note }),
      });
      if (res.status === 401) {
        router.push(`/${lang}/login`);
        return;
      }
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        // The server's reasons are written in Arabic; English falls back to the generic line.
        setNotice({ tone: 'error', text: (lang === 'ar' && body.error) || c.cancelError });
      } else {
        setNotice({ tone: 'ok', text: c.cancelled });
      }
      setConfirmingId(null);
      await load();
    } catch {
      setNotice({ tone: 'error', text: c.cancelError });
    } finally {
      setCancellingId(null);
    }
  };

  const signOut = async () => {
    await fetch('/api/patient/auth/logout', { method: 'POST' }).catch(() => undefined);
    router.push(`/${lang}`);
    router.refresh();
  };

  // Appointment times are a floating clinic wall clock: always format them in UTC.
  const formatDay = (iso: string) =>
    new Date(iso).toLocaleDateString(locale, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });

  const upcoming = (bookings ?? [])
    .filter((b) => b.is_upcoming)
    .sort((a, b) => a.appointment_datetime.localeCompare(b.appointment_datetime));
  const past = (bookings ?? []).filter((b) => !b.is_upcoming);

  const headerLink =
    'bg-white/20 text-white px-3 py-1.5 rounded-lg text-xs font-medium hover:bg-white/30 transition-colors';

  const card = (b: PatientBooking) => {
    // Many doctor names are stored with «د.» already; don't put a title in front of those.
    const named = /^(د\.|د\/|دكتور)/.test(b.doctor_name_ar.trim());
    const doctor = [named ? '' : b.doctor_title_ar, b.doctor_name_ar].filter(Boolean).join(' ');
    const specialty = lang === 'ar' ? b.specialty_ar : b.specialty_en;
    const clinic = lang === 'ar' ? b.clinic_name_ar : b.clinic_name_en;
    return (
      <li key={b.id} className="bg-white rounded-2xl p-4 shadow-card">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-bold text-gray-900">{formatDay(b.appointment_datetime)}</p>
            <p className="text-teal-700 font-semibold text-lg" dir="ltr" style={{ textAlign: isRtl ? 'right' : 'left' }}>
              {formatSlotClock(b.appointment_datetime, locale)}
            </p>
          </div>
          <span className={`shrink-0 px-2.5 py-1 rounded-full text-xs font-semibold ${STATUS_STYLE[b.status] ?? 'bg-gray-100 text-gray-700'}`}>
            {b.awaiting_payment ? c.awaitingPayment : (c.status[b.status] ?? b.status)}
          </span>
        </div>

        <div className="mt-3 text-sm text-gray-700 space-y-0.5">
          {doctor && <p className="font-medium text-gray-900">{doctor}</p>}
          {specialty && <p>{specialty}</p>}
          {clinic && <p>{clinic}</p>}
          {b.appointment_type !== 'telehealth' && b.clinic_address_ar && (
            <p className="text-gray-500">{b.clinic_address_ar}</p>
          )}
          {b.appointment_type !== 'telehealth' && b.map_url && (
            <a
              href={b.map_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block text-teal-700 font-medium hover:underline"
            >
              📍 {c.map}
            </a>
          )}
          <p className="text-gray-500">{b.appointment_type === 'telehealth' ? c.online : c.inPerson}</p>
        </div>

        {b.is_upcoming && b.cancel_block === null && (
          <div className="mt-4">
            {confirmingId === b.id ? (
              <div className="rounded-lg bg-rose-50 border border-rose-200 p-3">
                <p className="text-sm font-semibold text-rose-900 mb-2">{c.confirmQuestion}</p>
                <div className="space-y-1.5 mb-3">
                  {PATIENT_CANCEL_REASONS.map((r) => (
                    <label key={r.code} className="flex items-center gap-2 text-sm text-gray-800 cursor-pointer">
                      <input
                        type="radio"
                        name={`cancel-reason-${b.id}`}
                        value={r.code}
                        checked={reason === r.code}
                        onChange={() => setReason(r.code)}
                        className="accent-rose-600"
                      />
                      {r[lang]}
                    </label>
                  ))}
                </div>
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={c.notePlaceholder}
                  maxLength={300}
                  rows={2}
                  className="w-full mb-3 rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-rose-300"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void cancel(b.id)}
                    disabled={cancellingId === b.id || !reason}
                    className="bg-rose-600 text-white px-3 py-1.5 rounded-lg text-sm font-medium hover:bg-rose-700 disabled:opacity-60"
                  >
                    {cancellingId === b.id ? c.cancelling : c.confirmYes}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmingId(null)}
                    disabled={cancellingId === b.id}
                    className="bg-white border border-gray-300 text-gray-700 px-3 py-1.5 rounded-lg text-sm font-medium hover:bg-gray-50"
                  >
                    {c.confirmNo}
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => { setNotice(null); setReason(''); setNote(''); setConfirmingId(b.id); }}
                className="text-rose-700 border border-rose-200 px-3 py-1.5 rounded-lg text-sm font-medium hover:bg-rose-50"
              >
                {c.cancel}
              </button>
            )}
          </div>
        )}

        {b.doctor_id && b.status !== 'cancelled' && (
          <a
            href={`/${lang}/messages?doctor=${b.doctor_id}`}
            className="mt-3 inline-flex items-center gap-1 rounded-lg bg-teal-50 px-3 py-1.5 text-sm font-semibold text-teal-800 hover:bg-teal-100"
          >
            {c.messageDoctor}
          </a>
        )}

        {b.status === 'cancelled' && (b.cancelled_by || b.cancellation_reason) && (
          <p className="mt-3 text-xs text-gray-500">
            {b.cancelled_by === 'patient' ? c.cancelledByYou : b.cancelled_by && b.cancelled_by !== 'system' ? c.cancelledByClinic : ''}
            {b.cancelled_by && b.cancelled_by !== 'system' && b.cancellation_reason ? ' — ' : ''}
            {cancelReasonLabel(b.cancellation_reason, lang)}
          </p>
        )}

        {b.status === 'no_show' && <p className="mt-3 text-xs text-rose-700">{c.noShowNote}</p>}

        {b.is_upcoming && b.cancel_block === 'paid' && (
          <p className="mt-4 text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-3">
            {c.paidNote}
            {b.clinic_phone ? (
              <>
                {': '}
                <a href={`tel:${b.clinic_phone}`} dir="ltr" className="font-semibold underline">
                  {b.clinic_phone}
                </a>
              </>
            ) : (
              '.'
            )}
          </p>
        )}
      </li>
    );
  };

  return (
    <main className="min-h-screen flex flex-col bg-canvas bg-[radial-gradient(ellipse_at_top,rgb(23_153_143/0.16),transparent_55%)]" dir={isRtl ? 'rtl' : 'ltr'}>
      <header className="bg-brand-gradient text-white py-4 px-6 shadow-raised">
        <div className="max-w-2xl mx-auto flex items-center justify-between gap-3 flex-wrap">
          <h1 className="text-xl font-bold">{c.title}</h1>
          <div className="flex gap-2 flex-wrap">
            <a href={`/${lang}/messages`} className={headerLink}>{c.messages}</a>
            <a href={`/${lang}/history`} className={headerLink}>{c.history}</a>
            <a href={`/${lang}/appointments/new`} className={headerLink}>{c.bookDoctor}</a>
            <a href={`/${lang}/chat`} className={headerLink}>{c.newBooking}</a>
            <button type="button" onClick={() => void signOut()} className={headerLink}>{c.signOut}</button>
          </div>
        </div>
      </header>

      <div className="flex-1 w-full max-w-2xl mx-auto px-4 py-6">
        {notice && (
          <p
            role="status"
            className={`mb-4 rounded-lg px-4 py-3 text-sm ${notice.tone === 'ok' ? 'bg-emerald-50 text-emerald-900 border border-emerald-200' : 'bg-rose-50 text-rose-900 border border-rose-200'}`}
          >
            {notice.text}
          </p>
        )}

        {loadFailed ? (
          <div className="text-center py-16">
            <p className="text-gray-600 mb-4">{c.loadError}</p>
            <button type="button" onClick={() => void load()} className="bg-teal-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-teal-700">
              {c.retry}
            </button>
          </div>
        ) : bookings === null ? (
          <p className="text-center text-gray-500 py-16">{c.loading}</p>
        ) : (
          <>
            <section>
              <h2 className="text-sm font-bold text-gray-500 mb-3">{c.upcoming}</h2>
              {upcoming.length === 0 ? (
                <div className="bg-white rounded-xl border border-dashed border-gray-300 p-8 text-center">
                  <p className="text-gray-600 mb-4">{c.noUpcoming}</p>
                  <a href={`/${lang}/chat`} className="inline-block bg-teal-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-teal-700">
                    {c.noUpcomingCta}
                  </a>
                </div>
              ) : (
                <ul className="space-y-3">{upcoming.map(card)}</ul>
              )}
            </section>

            {past.length > 0 && (
              <section className="mt-8">
                <h2 className="text-sm font-bold text-gray-500 mb-3">{c.past}</h2>
                <ul className="space-y-3 opacity-90">{past.map(card)}</ul>
              </section>
            )}
          </>
        )}
      </div>
    </main>
  );
}
