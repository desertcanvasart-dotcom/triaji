'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import type { Lang } from '@triaji/shared/i18n';
import ChoiceInput from './ChoiceInput';

/**
 * Book a patient into one of the doctor's open slots on a later day — for the
 * patient who phones, or asks at the desk for next week. Used on the Today
 * screen by the doctor and by their assistants.
 *
 * Two pickers (day, then time) rather than one long list: a doctor with a
 * full template has hundreds of open slots across the look-ahead window.
 */

interface Slot {
  id: string;
  slot_datetime: string;
  duration_minutes: number | null;
  /** Set only for a doctor with several clinics. */
  clinic?: { name_ar: string; name_en: string | null } | null;
}

const T = {
  title:      { ar: 'حجز موعد لمريض', en: 'Book an appointment' },
  hint:       {
    ar: 'للمريض اللي اتصل أو عايز يحجز يوم تاني. هيوصله تأكيد على الموبايل.',
    en: 'For a patient who phoned or wants another day. They get a confirmation on their mobile.',
  },
  name:       { ar: 'اسم المريض', en: 'Patient name' },
  phone:      { ar: 'رقم الموبايل', en: 'Mobile number' },
  day:        { ar: 'اليوم', en: 'Day' },
  time:       { ar: 'الساعة', en: 'Time' },
  pickDay:    { ar: 'اختار اليوم', en: 'Pick a day' },
  pickTime:   { ar: 'اختار الساعة', en: 'Pick a time' },
  notes:      { ar: 'ملاحظات (اختياري)', en: 'Notes (optional)' },
  book:       { ar: 'احجز الموعد', en: 'Book appointment' },
  booking:    { ar: 'جاري الحجز...', en: 'Booking...' },
  cancel:     { ar: 'إلغاء', en: 'Cancel' },
  loading:    { ar: 'جاري تحميل المواعيد المتاحة...', en: 'Loading open slots...' },
  noSlots:    {
    ar: 'مفيش مواعيد متاحة في الجدول. ضيف مواعيد الأول.',
    en: 'No open slots in the schedule. Add availability first.',
  },
  manage:     { ar: 'إدارة المواعيد', en: 'Manage availability' },
  loadFailed: { ar: 'تعذر تحميل المواعيد المتاحة', en: 'Could not load open slots' },
  failed:     { ar: 'حصل خطأ، حاول تاني', en: 'Something went wrong, please try again' },
  done:       { ar: 'تم حجز الموعد وإرسال تأكيد للمريض', en: 'Appointment booked — confirmation sent to the patient' },
  doneNoMsg:  {
    ar: 'تم حجز الموعد، لكن رسالة التأكيد ماتبعتتش. بلّغ المريض بالموعد.',
    en: 'Appointment booked, but the confirmation could not be sent. Tell the patient the time.',
  },
} as const;

/** Slots are a floating clinic-local wall clock stored as naive-Z: read the
 *  UTC parts so the stored date and time show exactly. */
function dayKey(iso: string): string {
  return iso.slice(0, 10);
}

function formatDay(key: string, lang: Lang): string {
  return new Date(`${key}T00:00:00Z`).toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-GB', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

function formatTime(iso: string, lang: Lang): string {
  return new Date(iso).toLocaleTimeString(lang === 'ar' ? 'ar-EG' : 'en-GB', {
    timeZone: 'UTC',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

export default function BookAppointmentForm({
  lang,
  canManageSlots,
  onClose,
  onBooked,
}: {
  lang: Lang;
  /** Assistants can't open the availability page, so they don't get the link. */
  canManageSlots: boolean;
  onClose: () => void;
  onBooked: (message: string) => void;
}) {
  const t = (k: keyof typeof T) => T[k][lang];

  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [day, setDay] = useState('');
  const [slotId, setSlotId] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/doctor/bookings?locale=${lang}`, { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) throw new Error();
        const data = (await res.json()) as { slots?: Slot[] };
        if (!cancelled) setSlots(data.slots ?? []);
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [lang]);

  const days = useMemo(() => [...new Set((slots ?? []).map((s) => dayKey(s.slot_datetime)))], [slots]);
  const daySlots = useMemo(
    () => (slots ?? []).filter((s) => dayKey(s.slot_datetime) === day),
    [slots, day]
  );

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const res = await fetch('/api/doctor/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slot_id: slotId,
          patient_name: name,
          patient_phone: phone,
          notes,
          locale: lang,
        }),
      });
      const result = (await res.json()) as {
        success?: boolean;
        error?: string;
        confirmation_channel?: string | null;
      };
      if (!res.ok || !result.success) {
        setError(result.error ?? t('failed'));
        // The slot may just have been taken — drop it from the picker.
        if (res.status === 409) {
          setSlots((prev) => (prev ?? []).filter((s) => s.id !== slotId));
          setSlotId('');
        }
        return;
      }
      onBooked(result.confirmation_channel ? t('done') : t('doneNoMsg'));
    } catch {
      setError(t('failed'));
    } finally {
      setSaving(false);
    }
  }

  const inputClass =
    'border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-gray-50 disabled:text-gray-400';

  return (
    <form onSubmit={submit} className="bg-white rounded-2xl p-4 space-y-3 shadow-card">
      <div>
        <h2 className="text-base font-semibold text-navy">{t('title')}</h2>
        <p className="text-xs text-gray-500 mt-0.5">{t('hint')}</p>
      </div>

      {error && <div className="bg-rose-50 text-rose-700 text-sm rounded-lg p-3">{error}</div>}

      {loadError ? (
        <p className="text-sm text-rose-700">{t('loadFailed')}</p>
      ) : slots === null ? (
        <p className="text-sm text-gray-500">{t('loading')}</p>
      ) : slots.length === 0 ? (
        <div className="flex flex-wrap items-center gap-3 text-sm text-gray-600">
          <span>{t('noSlots')}</span>
          {canManageSlots && (
            <Link href={`/${lang}/doctor/availability`} className="font-semibold text-teal-700 hover:underline">
              {t('manage')}
            </Link>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('name')}
            aria-label={t('name')}
            required
            minLength={2}
            maxLength={100}
            className={inputClass}
          />
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="01XXXXXXXXX"
            aria-label={t('phone')}
            required
            inputMode="tel"
            dir="ltr"
            className={inputClass}
          />
          <select
            value={day}
            onChange={(e) => {
              setDay(e.target.value);
              setSlotId('');
            }}
            aria-label={t('day')}
            required
            className={inputClass}
          >
            <option value="">{t('pickDay')}</option>
            {days.map((d) => (
              <option key={d} value={d}>
                {formatDay(d, lang)}
              </option>
            ))}
          </select>
          <select
            value={slotId}
            onChange={(e) => setSlotId(e.target.value)}
            aria-label={t('time')}
            required
            disabled={!day}
            className={inputClass}
          >
            <option value="">{t('pickTime')}</option>
            {daySlots.map((s) => (
              <option key={s.id} value={s.id}>
                {formatTime(s.slot_datetime, lang)}
                {s.clinic ? ` — ${lang === 'en' ? s.clinic.name_en || s.clinic.name_ar : s.clinic.name_ar}` : ''}
              </option>
            ))}
          </select>
          <ChoiceInput
            kind="booking_note"
            side={lang}
            lang={lang}
            value={notes}
            onChange={setNotes}
            placeholder={t('notes')}
            ariaLabel={t('notes')}
            maxLength={500}
            className={inputClass}
            wrapperClassName="sm:col-span-2 lg:col-span-4"
          />
        </div>
      )}

      <div className="flex gap-2 justify-end">
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 border border-gray-300 rounded-lg text-sm text-gray-700 hover:bg-gray-50 transition-colors"
        >
          {t('cancel')}
        </button>
        {slots && slots.length > 0 && (
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white rounded-lg text-sm font-medium transition-colors"
          >
            {saving ? t('booking') : t('book')}
          </button>
        )}
      </div>
    </form>
  );
}
