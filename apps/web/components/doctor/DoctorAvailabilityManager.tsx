'use client';

import { useState, useEffect, useCallback } from 'react';
import type { Lang } from '@triaji/shared/i18n';
import Link from 'next/link';
import { buildSlotDatetime, formatSlotClock } from '@/lib/slots';
import { buildDayTimes, isValidLength, MIN_LENGTH_MIN, MAX_LENGTH_MIN } from '@/lib/schedule';

interface TimeOffBlock {
  id: string;
  starts_at: string;
  ends_at: string;
  reason: string | null;
}

interface Slot {
  id: string;
  slot_datetime: string;
  duration_minutes: number;
  is_booked: boolean;
  /** Live bookings in this slot (a slot can take several patients). */
  booked?: number;
  /** How many patients the slot takes (from its clinic, migration 095). */
  capacity?: number;
  location_id?: string | null;
}

interface Place {
  id: string;
  name_ar: string;
  name_en: string | null;
  is_main: boolean;
  is_active: boolean;
  patients_per_slot: number;
}

const T = {
  title:       { ar: 'مواعيدي المتاحة', en: 'My availability' },
  subtitle:    { ar: 'ظبّط المواعيد اللي المرضى يقدروا يحجزوا فيها', en: 'Set the times patients can book with you' },
  addWeekly:   { ar: 'جدول أسبوعي', en: 'Weekly schedule' },
  hideWeekly:  { ar: 'إخفاء الجدول', en: 'Hide schedule' },
  days:        { ar: 'الأيام', en: 'Days' },
  times:       { ar: 'المواعيد', en: 'Times' },
  weeks:       { ar: 'عدد الأسابيع', en: 'Weeks' },
  apply:       { ar: 'تطبيق الجدول', en: 'Apply schedule' },
  applying:    { ar: 'جاري الإضافة...', en: 'Applying...' },
  addSlots:    { ar: 'إضافة موعد', en: 'Add a slot' },
  date:        { ar: 'التاريخ', en: 'Date' },
  time:        { ar: 'الوقت', en: 'Time' },
  add:         { ar: 'إضافة', en: 'Add' },
  quickAdd:    { ar: 'إضافة سريعة:', en: 'Quick add:' },
  noSlots:     { ar: 'مفيش مواعيد', en: 'No slots' },
  booked:      { ar: 'محجوز', en: 'Booked' },
  perSlot:     { ar: 'عدد المرضى في الموعد الواحد', en: 'Patients per slot' },
  perSlotHint: {
    ar: 'لو بتكشف على أكتر من مريض في نفس الوقت (مثلاً متابعات سريعة). الموعد يفضل متاح لحد ما يتملى.',
    en: 'If you see more than one patient in the same time (e.g. quick follow-ups). A slot stays open until it is full.',
  },
  perSlotSaved: { ar: 'اتحفظ', en: 'Saved' },
  clinic:      { ar: 'العيادة', en: 'Clinic' },
  allClinics:  { ar: 'كل العيادات', en: 'All clinics' },
  pickClinic:  { ar: 'اختار العيادة اللي هتضيف لها مواعيد', en: 'Choose the clinic to add slots to' },
  forClinic:   { ar: 'في', en: 'at' },
  manage:      { ar: 'عياداتي', en: 'My clinics' },
  open:        { ar: 'متاح', en: 'Open' },
  loading:     { ar: 'جاري التحميل...', en: 'Loading...' },
  pickDate:    { ar: 'اختار تاريخ الأول', en: 'Select a date first' },
  pickDateTime:{ ar: 'اختار التاريخ والوقت', en: 'Select a date and time' },
  slotAdded:   { ar: 'تمت إضافة الموعد', en: 'Slot added' },
  slotDeleted: { ar: 'تم حذف الموعد', en: 'Slot removed' },
  failed:      { ar: 'حصل خطأ', en: 'Something went wrong' },
  dayOff:      { ar: 'إجازة', en: 'Day off' },
  hidden:      { ar: 'مخفي (إجازة)', en: 'Hidden (day off)' },
  offHint:     { ar: 'المواعيد دي مش ظاهرة للمرضى. شيل الإجازة من التقويم.', en: 'These slots are hidden from patients. Remove the day off from the calendar.' },
  calendar:    { ar: 'التقويم', en: 'Calendar' },
  from:        { ar: 'من', en: 'From' },
  to:          { ar: 'إلى', en: 'To' },
  length:      { ar: 'مدة الموعد', en: 'Appointment length' },
  minutes:     { ar: 'دقيقة', en: 'min' },
  addBreak:    { ar: '+ استراحة', en: '+ Break' },
  breakLabel:  { ar: 'استراحة', en: 'Break' },
  removeBreak: { ar: 'شيل الاستراحة', en: 'Remove break' },
  untickHint:  { ar: 'دوس على أي ميعاد عشان تشيله.', en: 'Tap a time to leave it out.' },
  noTimes:     { ar: 'مفيش مواعيد بين الوقتين دول. خلّي «إلى» بعد «من».', en: 'No times fit. Make “To” later than “From”.' },
  badLength:   { ar: `مدة الموعد بين ${MIN_LENGTH_MIN} و${MAX_LENGTH_MIN} دقيقة`, en: `Length must be ${MIN_LENGTH_MIN}–${MAX_LENGTH_MIN} minutes` },
};

const LENGTH_CHOICES = [10, 15, 20, 30, 45, 60];

/** Arabic counted noun: يوم، يومين، 3–10 أيام، 11+ يوم. */
function countAr(n: number, one: string, two: string, few: string): string {
  if (n === 1) return one;
  if (n === 2) return two;
  if (n >= 3 && n <= 10) return `${n} ${few}`;
  return `${n} ${one}`;
}

/** "≈ 2 an hour · 14 a day · 84 a week (6 days) · 336 slots over 4 weeks" */
function capacityText(lang: Lang, lengthMin: number, perDay: number, days: number, weeks: number): string {
  const perHour = Math.round((60 / lengthMin) * 10) / 10;
  const perWeek = perDay * days;
  const total = perWeek * weeks;
  return lang === 'ar'
    ? `≈ ${perHour} في الساعة · ${perDay} في اليوم · ${perWeek} في الأسبوع (${countAr(days, 'يوم', 'يومين', 'أيام')}) · ${total} ميعاد على ${countAr(weeks, 'أسبوع', 'أسبوعين', 'أسابيع')}`
    : `≈ ${perHour} an hour · ${perDay} a day · ${perWeek} a week (${days} days) · ${total} slots over ${weeks} weeks`;
}

const DAYS: Array<{ v: number; ar: string; en: string }> = [
  { v: 0, ar: 'الأحد', en: 'Sun' },
  { v: 1, ar: 'الاثنين', en: 'Mon' },
  { v: 2, ar: 'الثلاثاء', en: 'Tue' },
  { v: 3, ar: 'الأربعاء', en: 'Wed' },
  { v: 4, ar: 'الخميس', en: 'Thu' },
  { v: 5, ar: 'الجمعة', en: 'Fri' },
  { v: 6, ar: 'السبت', en: 'Sat' },
];
const QUICK = [
  { label: { ar: 'صباحاً', en: 'Morning' }, times: ['09:00', '10:00', '11:00'] },
  { label: { ar: 'ظهراً', en: 'Afternoon' }, times: ['14:00', '15:00', '16:00'] },
  { label: { ar: 'مساءً', en: 'Evening' }, times: ['17:00', '18:00', '19:00'] },
];

const BTN = 'rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-teal-800 disabled:opacity-50';
const BTN_ALT = 'rounded-xl border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 disabled:opacity-50';
const FIELD = 'rounded-xl border border-gray-300 bg-white px-3 py-2 text-sm focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20';

export default function DoctorAvailabilityManager({ lang }: { lang: Lang }) {
  const isRtl = lang === 'ar';
  const [slots, setSlots] = useState<Slot[]>([]);
  const [timeOff, setTimeOff] = useState<TimeOffBlock[]>([]);
  const [perSlot, setPerSlot] = useState(1);
  const [places, setPlaces] = useState<Place[]>([]);
  /** The clinic being worked on; '' = all clinics (view only). */
  const [placeId, setPlaceId] = useState<string>('');
  const [perSlotSaving, setPerSlotSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ text: string; ok: boolean } | null>(null);

  const [selectedDate, setSelectedDate] = useState('');
  const [newTime, setNewTime] = useState('');
  const [adding, setAdding] = useState(false);

  const [showBulk, setShowBulk] = useState(false);
  const [bulkDays, setBulkDays] = useState<number[]>([]);
  const [bulkFrom, setBulkFrom] = useState('17:00');
  const [bulkTo, setBulkTo] = useState('21:00');
  const [bulkLength, setBulkLength] = useState(30);
  const [bulkBreak, setBulkBreak] = useState<{ from: string; to: string } | null>(null);
  /** Times the doctor unticked from the generated list. */
  const [bulkLeftOut, setBulkLeftOut] = useState<string[]>([]);
  const [bulkWeeks, setBulkWeeks] = useState(4);
  const [bulkAdding, setBulkAdding] = useState(false);

  // Start the length at the doctor's default visit type, when there is one.
  useEffect(() => {
    let alive = true;
    fetch('/api/doctor/visit-types')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { visit_types?: Array<{ duration_minutes: number; is_default: boolean }> } | null) => {
        const types = d?.visit_types ?? [];
        const pick = types.find((v) => v.is_default) ?? types[0];
        if (alive && pick && isValidLength(pick.duration_minutes)) setBulkLength(pick.duration_minutes);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const several = places.length > 1;
  const place = places.find((p) => p.id === placeId) ?? null;
  const mainPlace = places.find((p) => p.is_main) ?? null;
  /** Adding needs one clinic: the chosen one, or the only one. */
  const target = several ? (place && place.is_active ? place : null) : mainPlace;
  const placeName = (id: string | null | undefined) => {
    const p = places.find((x) => x.id === id) ?? mainPlace;
    return p ? (lang === 'en' ? p.name_en || p.name_ar : p.name_ar) : '';
  };

  // The per-slot setting shows the chosen clinic's own number.
  const targetId = target?.id;
  const targetPerSlot = target?.patients_per_slot;
  useEffect(() => {
    if (targetPerSlot) setPerSlot(targetPerSlot);
  }, [targetId, targetPerSlot]);

  /** The clinic's slots only, when one is chosen; slots of a deleted clinic count as the main one's. */
  const visibleSlots = several && place ? slots.filter((s) => (s.location_id ?? mainPlace?.id) === place.id) : slots;

  const generatedTimes = buildDayTimes(bulkFrom, bulkTo, bulkLength, bulkBreak?.from, bulkBreak?.to);
  const bulkTimes = generatedTimes.filter((t) => !bulkLeftOut.includes(t));

  function flash(text: string, ok: boolean) {
    setToast({ text, ok });
    setTimeout(() => setToast(null), 3000);
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days: string[] = [];
  for (let i = 0; i < 30; i++) {
    const d = new Date(today);
    d.setDate(d.getDate() + i);
    days.push(d.toISOString().split('T')[0]!);
  }

  async function savePerSlot(n: number) {
    if (n === perSlot) return;
    const before = perSlot;
    setPerSlot(n);
    setPerSlotSaving(true);
    try {
      const res = await fetch('/api/doctor/availability/capacity', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ patients_per_slot: n, location_id: target?.id, locale: lang }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || '');
      flash(T.perSlotSaved[lang], true);
      void fetchSlots();
    } catch (e) {
      setPerSlot(before);
      flash((e instanceof Error && e.message) || T.failed[lang], false);
    } finally {
      setPerSlotSaving(false);
    }
  }

  const fetchSlots = useCallback(async () => {
    setLoading(true);
    try {
      const from = new Date(today).toISOString();
      const to = new Date(today.getTime() + 30 * 86_400_000).toISOString();
      const res = await fetch(`/api/doctor/availability?from=${from}&to=${to}`);
      const data = await res.json().catch(() => null);
      setSlots(res.ok && data ? (data.slots ?? []) : []);
      setTimeOff(res.ok && data ? (data.time_off ?? []) : []);
      if (res.ok && data && Array.isArray(data.locations)) {
        const list = data.locations as Place[];
        setPlaces(list);
        // Start on the main clinic; keep the doctor's choice across reloads.
        setPlaceId((cur) => (cur && list.some((p) => p.id === cur) ? cur : (list.find((p) => p.is_main)?.id ?? '')));
      } else if (res.ok && data && typeof data.patients_per_slot === 'number') {
        setPerSlot(data.patients_per_slot);
      }
    } catch {
      setSlots([]);
      setTimeOff([]);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    fetchSlots();
  }, [fetchSlots]);

  const slotsByDate: Record<string, Slot[]> = {};
  for (const s of visibleSlots) {
    const key = new Date(s.slot_datetime).toISOString().split('T')[0] ?? '';
    (slotsByDate[key] ??= []).push(s);
  }

  /** Slots and day off share the floating clinic-local convention (lib/slots.ts). */
  function slotHidden(s: Slot): boolean {
    const start = new Date(s.slot_datetime).getTime();
    const end = start + (s.duration_minutes ?? 30) * 60_000;
    return timeOff.some((b) => start < new Date(b.ends_at).getTime() && new Date(b.starts_at).getTime() < end);
  }

  function dayOffFor(day: string): TimeOffBlock | null {
    const start = new Date(`${day}T00:00:00.000Z`).getTime();
    const end = start + 86_400_000;
    return (
      timeOff.find((b) => new Date(b.starts_at).getTime() <= start && new Date(b.ends_at).getTime() >= end) ?? null
    );
  }

  async function addSlot(date: string, time: string) {
    const iso = buildSlotDatetime(date, time);
    if (!iso) return false;
    const res = await fetch('/api/doctor/availability', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slot_datetime: iso, location_id: target?.id }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      if (data.error) flash(data.error, false);
    }
    return res.ok;
  }

  async function handleAddSingle() {
    if (!target) {
      flash(T.pickClinic[lang], false);
      return;
    }
    if (!selectedDate || !newTime) {
      flash(T.pickDateTime[lang], false);
      return;
    }
    setAdding(true);
    const ok = await addSlot(selectedDate, newTime);
    if (ok) flash(T.slotAdded[lang], true);
    if (ok) {
      setNewTime('');
      fetchSlots();
    }
    setAdding(false);
  }

  async function handleQuickAdd(times: string[]) {
    if (!target) {
      flash(T.pickClinic[lang], false);
      return;
    }
    if (!selectedDate) {
      flash(T.pickDate[lang], false);
      return;
    }
    setAdding(true);
    let added = 0;
    for (const t of times) if (await addSlot(selectedDate, t)) added++;
    flash(`${added}/${times.length} ✓`, added > 0);
    fetchSlots();
    setAdding(false);
  }

  async function handleBulk() {
    if (!target) {
      flash(T.pickClinic[lang], false);
      return;
    }
    if (!isValidLength(bulkLength)) {
      flash(T.badLength[lang], false);
      return;
    }
    if (bulkDays.length === 0 || bulkTimes.length === 0) {
      flash(lang === 'ar' ? 'اختار الأيام والمواعيد' : 'Pick days and times', false);
      return;
    }
    setBulkAdding(true);
    const res = await fetch('/api/doctor/availability/bulk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        days_of_week: bulkDays,
        times: bulkTimes,
        weeks: bulkWeeks,
        duration_minutes: bulkLength,
        location_id: target.id,
      }),
    });
    const data = await res.json().catch(() => ({}));
    flash(res.ok ? (data.message ?? T.slotAdded[lang]) : (data.error ?? T.failed[lang]), res.ok);
    if (res.ok) {
      fetchSlots();
      setShowBulk(false);
    }
    setBulkAdding(false);
  }

  async function handleDelete(id: string) {
    const res = await fetch(`/api/doctor/availability/${id}`, { method: 'DELETE' });
    const data = await res.json().catch(() => ({}));
    flash(res.ok ? T.slotDeleted[lang] : (data.error ?? T.failed[lang]), res.ok);
    if (res.ok) fetchSlots();
  }

  const chip = (active: boolean) =>
    `px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors ${
      active ? 'bg-teal-600 text-white border-teal-600' : 'bg-white text-gray-700 border-gray-300'
    }`;

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'}>
      {toast && (
        <div className={`mb-4 rounded-lg px-4 py-2 text-sm ${toast.ok ? 'bg-green-50 text-green-700' : 'bg-rose-50 text-rose-700'}`}>
          {toast.text}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 mb-6 relative overflow-hidden rounded-3xl bg-brand-gradient p-5 sm:p-6 text-white shadow-raised before:pointer-events-none before:absolute before:-top-16 before:end-[-3rem] before:h-48 before:w-48 before:rounded-full before:bg-white/10 before:content-['']">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-white"><span aria-hidden>🗓️</span>{T.title[lang]}</h1>
          <p className="text-sm text-white/85 mt-1">{T.subtitle[lang]}</p>
        </div>
        <button onClick={() => setShowBulk((v) => !v)} className="rounded-xl bg-white px-4 py-2 text-sm font-semibold text-teal-700 shadow-sm hover:bg-teal-50 transition-colors">
          {showBulk ? T.hideWeekly[lang] : T.addWeekly[lang]}
        </button>
      </div>

      {several && (
        <div className="bg-white rounded-2xl p-4 mb-6 shadow-card flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-gray-700 me-1">🏥 {T.clinic[lang]}:</span>
          <button type="button" onClick={() => setPlaceId('')} aria-pressed={placeId === ''} className={chip(placeId === '')}>
            {T.allClinics[lang]}
          </button>
          {places.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPlaceId(p.id)}
              aria-pressed={placeId === p.id}
              className={`${chip(placeId === p.id)} ${p.is_active ? '' : 'opacity-50'}`}
            >
              {lang === 'en' ? p.name_en || p.name_ar : p.name_ar}
            </button>
          ))}
          <Link href={`/${lang}/doctor/clinics`} className="ms-auto text-xs font-medium text-teal-700 hover:underline">
            {T.manage[lang]} {isRtl ? '←' : '→'}
          </Link>
          {!target && <p className="w-full text-xs text-amber-700">{T.pickClinic[lang]}</p>}
        </div>
      )}

      {showBulk && (
        <div className="bg-white rounded-2xl p-5 mb-6 space-y-4 shadow-card">
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2">{T.days[lang]}</label>
            <div className="flex flex-wrap gap-2">
              {DAYS.map((d) => (
                <button
                  key={d.v}
                  onClick={() => setBulkDays((p) => (p.includes(d.v) ? p.filter((x) => x !== d.v) : [...p, d.v]))}
                  className={chip(bulkDays.includes(d.v))}
                >
                  {d[lang]}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">{T.from[lang]}</label>
              <input type="time" value={bulkFrom} onChange={(e) => { setBulkFrom(e.target.value); setBulkLeftOut([]); }} className={`${FIELD} w-32`} dir="ltr" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">{T.to[lang]}</label>
              <input type="time" value={bulkTo} onChange={(e) => { setBulkTo(e.target.value); setBulkLeftOut([]); }} className={`${FIELD} w-32`} dir="ltr" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">{T.length[lang]}</label>
              <div className="flex items-center gap-2">
                <select
                  value={LENGTH_CHOICES.includes(bulkLength) ? bulkLength : ''}
                  onChange={(e) => { if (e.target.value) { setBulkLength(Number(e.target.value)); setBulkLeftOut([]); } }}
                  className={`${FIELD} w-28`}
                >
                  {!LENGTH_CHOICES.includes(bulkLength) && <option value="">{bulkLength}</option>}
                  {LENGTH_CHOICES.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
                <span className="text-sm text-gray-500">{T.minutes[lang]}</span>
              </div>
            </div>
            {!bulkBreak && (
              <button type="button" onClick={() => { setBulkBreak({ from: '19:00', to: '19:30' }); setBulkLeftOut([]); }} className={`${BTN_ALT} text-sm`}>
                {T.addBreak[lang]}
              </button>
            )}
          </div>
          {bulkBreak && (
            <div className="flex flex-wrap items-end gap-3 rounded-xl bg-gray-50 p-3">
              <span className="text-sm font-semibold text-gray-700 self-center">{T.breakLabel[lang]}</span>
              <div>
                <label className="block text-xs text-gray-600 mb-1">{T.from[lang]}</label>
                <input type="time" value={bulkBreak.from} onChange={(e) => { setBulkBreak({ ...bulkBreak, from: e.target.value }); setBulkLeftOut([]); }} className={`${FIELD} w-32`} dir="ltr" />
              </div>
              <div>
                <label className="block text-xs text-gray-600 mb-1">{T.to[lang]}</label>
                <input type="time" value={bulkBreak.to} onChange={(e) => { setBulkBreak({ ...bulkBreak, to: e.target.value }); setBulkLeftOut([]); }} className={`${FIELD} w-32`} dir="ltr" />
              </div>
              <button type="button" onClick={() => { setBulkBreak(null); setBulkLeftOut([]); }} className="text-sm text-rose-600 hover:underline self-center">
                {T.removeBreak[lang]}
              </button>
            </div>
          )}
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2">{T.times[lang]}</label>
            {generatedTimes.length === 0 ? (
              <p className="text-sm text-amber-700">{T.noTimes[lang]}</p>
            ) : (
              <>
                <div className="flex flex-wrap gap-2">
                  {generatedTimes.map((t) => (
                    <button
                      key={t}
                      type="button"
                      dir="ltr"
                      onClick={() => setBulkLeftOut((p) => (p.includes(t) ? p.filter((x) => x !== t) : [...p, t]))}
                      className={chip(!bulkLeftOut.includes(t))}
                    >
                      {t}
                    </button>
                  ))}
                </div>
                <p className="mt-1.5 text-xs text-gray-500">{T.untickHint[lang]}</p>
              </>
            )}
          </div>
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2">{T.weeks[lang]}</label>
            <select value={bulkWeeks} onChange={(e) => setBulkWeeks(Number(e.target.value))} className={`${FIELD} w-32`}>
              <option value={2}>2</option>
              <option value={4}>4</option>
              <option value={8}>8</option>
            </select>
          </div>
          {bulkTimes.length > 0 && bulkDays.length > 0 && (
            <p className="rounded-lg bg-teal-50 px-3 py-2.5 text-sm font-medium text-teal-900">
              {capacityText(lang, bulkLength, bulkTimes.length, bulkDays.length, bulkWeeks)}
            </p>
          )}
          <button onClick={handleBulk} disabled={bulkAdding} className={BTN}>
            {bulkAdding ? T.applying[lang] : T.apply[lang]}
          </button>
        </div>
      )}

      <div className="bg-white rounded-2xl p-5 mb-6 shadow-card flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 max-w-xl">
          <h3 className="text-sm font-semibold text-gray-900">
            {T.perSlot[lang]}
            {several && target && (
              <span className="font-normal text-gray-500">
                {' '}
                {T.forClinic[lang]} «{placeName(target.id)}»
              </span>
            )}
          </h3>
          <p className="mt-1 text-xs text-gray-500">{T.perSlotHint[lang]}</p>
        </div>
        <div role="radiogroup" aria-label={T.perSlot[lang]} className={`flex gap-1 rounded-xl bg-gray-50 p-1 ${target ? '' : 'hidden'}`}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={perSlot === n}
              disabled={perSlotSaving}
              onClick={() => void savePerSlot(n)}
              className={`h-9 w-9 rounded-lg text-sm font-semibold transition-colors ${
                perSlot === n ? 'bg-teal-600 text-white' : 'text-gray-700 hover:bg-white'
              }`}
            >
              {n.toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-US')}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-2xl p-5 mb-6 shadow-card">
        <h3 className="text-sm font-semibold text-gray-900 mb-3">{T.addSlots[lang]}</h3>
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-xs text-gray-600 mb-1">{T.date[lang]}</label>
            <input type="date" value={selectedDate} min={days[0]} max={days[days.length - 1]} onChange={(e) => setSelectedDate(e.target.value)} className={FIELD} />
          </div>
          <div>
            <label className="block text-xs text-gray-600 mb-1">{T.time[lang]}</label>
            <input type="time" value={newTime} onChange={(e) => setNewTime(e.target.value)} className={FIELD} />
          </div>
          <button onClick={handleAddSingle} disabled={adding} className={BTN}>
            {adding ? '...' : T.add[lang]}
          </button>
          <div className="border-s border-gray-300 ps-3 ms-2">
            <p className="text-xs text-gray-500 mb-1.5">{T.quickAdd[lang]}</p>
            <div className="flex gap-2">
              {QUICK.map((q) => (
                <button key={q.label.en} onClick={() => handleQuickAdd(q.times)} disabled={adding} className={`${BTN_ALT} text-xs py-1`}>
                  {q.label[lang]}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="text-center py-12 text-gray-500">{T.loading[lang]}</div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {days.map((day) => {
            const daySlots = (slotsByDate[day] ?? []).sort((a, b) => a.slot_datetime.localeCompare(b.slot_datetime));
            const date = new Date(day + 'T00:00:00');
            const label = date.toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-GB', { weekday: 'short', day: '2-digit', month: 'short' });
            const off = dayOffFor(day);
            return (
              <div
                key={day}
                className={`border rounded-lg p-3 min-h-[110px] cursor-pointer ${
                  selectedDate === day ? 'border-teal-600 bg-teal-50' : off ? 'border-gray-200 bg-gray-100' : 'border-gray-200 bg-white'
                }`}
                onClick={() => setSelectedDate(day)}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-medium text-gray-500">{label}</span>
                  {off && (
                    <span className="text-[11px] font-semibold text-gray-600 bg-white border border-gray-300 rounded-full px-2 py-0.5">
                      {T.dayOff[lang]}
                    </span>
                  )}
                </div>
                {off && daySlots.some((s) => !s.is_booked) && (
                  <p className="text-[11px] text-gray-500 mb-2">
                    {T.offHint[lang]}{' '}
                    <Link
                      href={`/${lang}/doctor/calendar`}
                      onClick={(e) => e.stopPropagation()}
                      className="text-teal-700 font-medium hover:underline"
                    >
                      {T.calendar[lang]}
                    </Link>
                  </p>
                )}
                {daySlots.length === 0 ? (
                  <p className="text-xs text-gray-300">{T.noSlots[lang]}</p>
                ) : (
                  <div className="space-y-1">
                    {daySlots.map((s) => {
                      const hidden = !s.is_booked && slotHidden(s);
                      return (
                      <div
                        key={s.id}
                        className={`flex items-center justify-between px-2 py-1 rounded text-xs ${
                          s.is_booked ? 'bg-rose-50 text-rose-700' : hidden ? 'bg-gray-200 text-gray-500' : 'bg-green-50 text-green-700'
                        }`}
                      >
                        <span className={`min-w-0 truncate ${hidden ? 'line-through' : ''}`}>
                          {formatSlotClock(s.slot_datetime, lang === 'ar' ? 'ar-EG' : 'en-US')}
                          {several && !place && (
                            <span className="ms-1 text-[10px] font-medium text-gray-500">· {placeName(s.location_id)}</span>
                          )}
                        </span>
                        <div className="flex items-center gap-1">
                          <span>
                            {s.is_booked ? T.booked[lang] : hidden ? T.hidden[lang] : T.open[lang]}
                            {(s.capacity ?? perSlot) > 1 && (
                              <span dir="ltr" className="ms-1 font-semibold">
                                {Math.min(s.booked ?? 0, s.capacity ?? perSlot)}/{s.capacity ?? perSlot}
                              </span>
                            )}
                          </span>
                          {!s.is_booked && !(s.booked ?? 0) && (
                            <button
                              onClick={(e) => { e.stopPropagation(); handleDelete(s.id); }}
                              className="text-rose-400 hover:text-rose-600 ms-1"
                              title="×"
                            >
                              &times;
                            </button>
                          )}
                        </div>
                      </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
