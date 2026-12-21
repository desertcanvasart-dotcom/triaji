'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Lang } from '@triaji/shared/i18n';
import PlaceChooser, { placeWhere } from '@/components/booking/PlaceChooser';
import type { PublicPlace } from '@/lib/booking/place';

const T = {
  title:      { ar: 'احجز عند دكتور', en: 'Book a doctor' },
  subtitle:   {
    ar: 'اختار الدكتور والموعد اللي يناسبك — من غير ما تعدّي على أسئلة الفرز.',
    en: 'Pick a doctor and a time that suits you — no triage questions needed.',
  },
  back:       { ar: 'مواعيدي', en: 'My appointments' },
  triage:     { ar: 'مش عارف تروح لمين؟ جرّب الفرز', en: 'Not sure who to see? Try triage' },
  search:     { ar: 'دوّر باسم الدكتور، التخصص أو العيادة', en: 'Search by doctor, specialty or clinic' },
  loading:    { ar: 'جاري التحميل…', en: 'Loading…' },
  loadFailed: { ar: 'تعذّر تحميل الأطباء', en: 'Could not load doctors' },
  empty:      { ar: 'مفيش أطباء عندهم مواعيد متاحة دلوقتي.', en: 'No doctors have open appointments right now.' },
  noMatch:    { ar: 'مفيش نتايج للبحث ده.', en: 'Nothing matches that search.' },
  fee:        { ar: 'الكشف', en: 'Fee' },
  egp:        { ar: 'ج.م', en: 'EGP' },
  nextSlot:   { ar: 'أقرب موعد', en: 'Next opening' },
  choose:     { ar: 'اختار موعد', en: 'Choose a time' },
  change:     { ar: 'تغيير الدكتور', en: 'Change doctor' },
  noSlots:    { ar: 'مفيش مواعيد متاحة عند الدكتور ده دلوقتي.', en: 'This doctor has no open times right now.' },
  yourName:   { ar: 'اسمك بالكامل', en: 'Your full name' },
  confirm:    { ar: 'تأكيد الحجز', en: 'Confirm booking' },
  booking:    { ar: 'جاري الحجز…', en: 'Booking…' },
  failed:     { ar: 'حصل خطأ، حاول تاني', en: 'Something went wrong, please try again' },
  done:       { ar: 'تم الحجز ✅', en: 'Booked ✅' },
  doneHint:   { ar: 'هتلاقي الموعد في صفحة مواعيدي.', en: 'You will find it under My appointments.' },
  seeAll:     { ar: 'عرض مواعيدي', en: 'See my appointments' },
  another:    { ar: 'حجز موعد تاني', en: 'Book another' },
  clinics:    { ar: 'عيادات', en: 'clinics' },
  nearMe:     { ar: '📍 الأقرب ليا', en: '📍 Nearest to me' },
  locating:   { ar: 'بنحدد مكانك…', en: 'Finding you…' },
  nearOn:     { ar: 'مرتّبين من الأقرب لمكانك', en: 'Sorted nearest to you' },
  nearOff:    { ar: 'إلغاء', en: 'Clear' },
  geoDenied:  {
    ar: 'مقدرناش نعرف مكانك. اسمح للمتصفح بمعرفة الموقع، أو اختار محافظتك من تحت.',
    en: 'We could not get your location. Allow location in your browser, or pick your governorate below.',
  },
  governorate:{ ar: 'المحافظة', en: 'Governorate' },
  allGovs:    { ar: 'كل المحافظات', en: 'All governorates' },
  within:     { ar: 'المسافة', en: 'Distance' },
  anyKm:      { ar: 'أي مسافة', en: 'Any' },
  km:         { ar: 'كم', en: 'km' },
  away:       { ar: 'على بُعد', en: 'away' },
  noNear:     { ar: 'مفيش دكاترة في المسافة دي — جرّب مسافة أكبر.', en: 'No doctors within that distance — try a wider one.' },
  from:       { ar: 'من', en: 'from' },
};

interface Doctor {
  id: string;
  name_ar: string;
  name_en: string | null;
  title_ar: string | null;
  specialty_ar: string | null;
  specialty_en: string | null;
  clinic_ar: string | null;
  clinic_en: string | null;
  address_ar: string | null;
  fee_egp: number | null;
  next_slot: string;
  open_slots: number;
  /** The doctor's active clinics (migration 094). */
  places?: PublicPlace[];
  /** With the patient's location: km to the nearest pinned clinic. */
  distance_km?: number | null;
  nearest_place_id?: string | null;
}

const RADII = [5, 10, 25, 50] as const;

interface Slot {
  id: string;
  slotDatetime: string;
  locationId?: string | null;
}

export default function BookDoctor({ lang }: { lang: Lang }) {
  const router = useRouter();
  const isRtl = lang === 'ar';
  const t = (k: keyof typeof T) => T[k][lang];
  const locale = lang === 'ar' ? 'ar-EG' : 'en-GB';

  const [doctors, setDoctors] = useState<Doctor[] | null>(null);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [doctor, setDoctor] = useState<Doctor | null>(null);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [places, setPlaces] = useState<PublicPlace[]>([]);
  const [placeId, setPlaceId] = useState<string | null>(null);
  const [slotId, setSlotId] = useState('');
  const [needsName, setNeedsName] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [booked, setBooked] = useState<{ doctor: string; when: string } | null>(null);
  // Nearest to me: the browser's location, used for the list order only (not stored).
  const [here, setHere] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [geoDenied, setGeoDenied] = useState(false);
  const [radius, setRadius] = useState<number | null>(null);
  const [gov, setGov] = useState('');

  // Appointment times are a floating clinic wall clock: always format them in UTC.
  const day = useCallback(
    (iso: string) => new Date(iso).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }),
    [locale]
  );
  const time = useCallback(
    (iso: string) => new Date(iso).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }),
    [locale]
  );

  const doctorName = (d: Doctor) => {
    if (lang === 'en' && d.name_en) return d.name_en;
    // Many names are stored with «د.» already; don't put a title in front of those.
    const named = /^(د\.|د\/|دكتور|أ\.د)/.test(d.name_ar.trim());
    return [named ? '' : d.title_ar, d.name_ar].filter(Boolean).join(' ');
  };

  const loadDoctors = useCallback(async () => {
    setError('');
    try {
      const at = here ? `&lat=${here.lat.toFixed(5)}&lng=${here.lng.toFixed(5)}` : '';
      const res = await fetch(`/api/patient/doctors?locale=${lang}${at}`, { cache: 'no-store' });
      if (res.status === 401) {
        router.push(`/${lang}/login`);
        return;
      }
      const data = (await res.json()) as { doctors?: Doctor[]; error?: string };
      if (!res.ok) throw new Error(data.error);
      setDoctors(data.doctors ?? []);
    } catch {
      setError(T.loadFailed[lang]);
      setDoctors([]);
    }
  }, [lang, router, here]);

  function findMe() {
    setGeoDenied(false);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoDenied(true);
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        setDoctors(null);
        setHere({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      },
      () => {
        setLocating(false);
        setGeoDenied(true);
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 }
    );
  }

  function clearNear() {
    setDoctors(null);
    setHere(null);
    setRadius(null);
  }

  // Governorates that have a bookable clinic, for the filter.
  const govs = useMemo(() => {
    const names = new Set<string>();
    for (const d of doctors ?? []) {
      for (const p of d.places ?? []) {
        const n = lang === 'en' ? p.governorate_en || p.governorate_ar : p.governorate_ar;
        if (n) names.add(n);
      }
    }
    return [...names].sort((a, b) => a.localeCompare(b, lang));
  }, [doctors, lang]);

  useEffect(() => {
    void loadDoctors();
  }, [loadDoctors]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (doctors ?? []).filter((d) => {
      if (
        q &&
        ![d.name_ar, d.name_en, d.specialty_ar, d.specialty_en, d.clinic_ar, d.clinic_en,
          ...(d.places ?? []).flatMap((p) => [p.name_ar, p.name_en, p.area_ar, p.governorate_ar, p.governorate_en])]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(q)
      )
        return false;
      if (gov && !(d.places ?? []).some((p) => (lang === 'en' ? p.governorate_en || p.governorate_ar : p.governorate_ar) === gov))
        return false;
      if (here && radius !== null && (d.distance_km == null || d.distance_km > radius)) return false;
      return true;
    });
  }, [doctors, query, gov, here, radius, lang]);

  async function pick(d: Doctor) {
    setDoctor(d);
    setSlots(null);
    setSlotId('');
    setError('');
    try {
      const res = await fetch(`/api/doctors/${d.id}/slots?days=30`, { cache: 'no-store' });
      const data = (await res.json()) as { slots?: Slot[]; places?: PublicPlace[] };
      setSlots(res.ok ? (data.slots ?? []) : []);
      const list = res.ok ? (data.places ?? []) : [];
      setPlaces(list);
      // Start on the clinic nearest to the patient when we know it.
      const nearest = d.nearest_place_id && list.some((p) => p.id === d.nearest_place_id) ? d.nearest_place_id : null;
      setPlaceId(nearest ?? list[0]?.id ?? null);
    } catch {
      setSlots([]);
      setPlaces([]);
    }
  }

  const days = useMemo(() => {
    const groups = new Map<string, Slot[]>();
    // With several clinics, only the chosen clinic's times.
    const shown = places.length > 1 && placeId ? (slots ?? []).filter((s) => s.locationId === placeId) : (slots ?? []);
    for (const s of shown) {
      const key = s.slotDatetime.slice(0, 10);
      groups.set(key, [...(groups.get(key) ?? []), s]);
    }
    return [...groups.entries()];
  }, [slots, places, placeId]);

  async function book(e: React.FormEvent) {
    e.preventDefault();
    if (!doctor || !slotId) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/patient/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ doctor_id: doctor.id, slot_id: slotId, patient_name: name || undefined, locale: lang }),
      });
      if (res.status === 401) {
        router.push(`/${lang}/login`);
        return;
      }
      const data = (await res.json()) as { success?: boolean; error?: string; needs_name?: boolean };
      if (!res.ok || !data.success) {
        if (data.needs_name) setNeedsName(true);
        setError(data.error ?? t('failed'));
        if (res.status === 409) void pick(doctor);
        return;
      }
      const chosen = slots?.find((s) => s.id === slotId);
      setBooked({ doctor: doctorName(doctor), when: chosen ? `${day(chosen.slotDatetime)} · ${time(chosen.slotDatetime)}` : '' });
    } catch {
      setError(t('failed'));
    } finally {
      setBusy(false);
    }
  }

  const headerLink = 'bg-white/20 text-white px-3 py-1.5 rounded-lg text-xs font-medium hover:bg-white/30 transition-colors';

  return (
    <main className="min-h-screen flex flex-col bg-canvas bg-[radial-gradient(ellipse_at_top,rgb(23_153_143/0.16),transparent_55%)]" dir={isRtl ? 'rtl' : 'ltr'}>
      <header className="bg-brand-gradient text-white py-4 px-6 shadow-raised">
        <div className="max-w-2xl mx-auto flex items-center justify-between gap-3 flex-wrap">
          <h1 className="text-xl font-bold">{t('title')}</h1>
          <a href={`/${lang}/appointments`} className={headerLink}>{t('back')}</a>
        </div>
      </header>

      <div className="flex-1 w-full max-w-2xl mx-auto px-4 py-6 space-y-4">
        {booked ? (
          <div className="bg-white rounded-xl border border-emerald-200 p-6 text-center space-y-2">
            <p className="text-lg font-bold text-emerald-700">{t('done')}</p>
            <p className="font-medium text-gray-900"><bdi>{booked.doctor}</bdi></p>
            <p className="text-sm text-gray-600">{booked.when}</p>
            <p className="text-xs text-gray-500">{t('doneHint')}</p>
            <div className="flex flex-wrap justify-center gap-2 pt-2">
              <a href={`/${lang}/appointments`} className="bg-teal-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-teal-700">
                {t('seeAll')}
              </a>
              <button
                type="button"
                onClick={() => {
                  setBooked(null);
                  setDoctor(null);
                  setDoctors(null);
                  void loadDoctors();
                }}
                className="border border-gray-300 text-gray-700 px-4 py-2 rounded-lg text-sm font-medium hover:bg-gray-50"
              >
                {t('another')}
              </button>
            </div>
          </div>
        ) : doctor ? (
          <form onSubmit={book} className="space-y-4">
            <div className="bg-white rounded-2xl p-4 flex items-start justify-between gap-3 shadow-card">
              <div>
                <p className="font-bold text-gray-900"><bdi>{doctorName(doctor)}</bdi></p>
                <p className="text-sm text-gray-600">
                  {[lang === 'en' ? (doctor.specialty_en ?? doctor.specialty_ar) : doctor.specialty_ar, lang === 'en' ? (doctor.clinic_en ?? doctor.clinic_ar) : doctor.clinic_ar]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                {doctor.address_ar && places.length === 0 && <p className="text-xs text-gray-500 mt-1">{doctor.address_ar}</p>}
              </div>
              <button type="button" onClick={() => setDoctor(null)} className="text-xs font-medium text-teal-700 hover:underline whitespace-nowrap">
                {t('change')}
              </button>
            </div>

            <div className="bg-white rounded-2xl p-4 shadow-card">
              {places.length > 0 && (
                <div className="mb-4">
                  <PlaceChooser
                    places={places}
                    selectedId={placeId}
                    onSelect={(id) => {
                      setPlaceId(id);
                      setSlotId('');
                    }}
                    lang={lang}
                  />
                </div>
              )}
              <h2 className="text-sm font-semibold text-gray-900 mb-3">{t('choose')}</h2>
              {slots === null ? (
                <p className="text-sm text-gray-500">{t('loading')}</p>
              ) : days.length === 0 ? (
                <p className="text-sm text-gray-500">{t('noSlots')}</p>
              ) : (
                <div className="space-y-4 max-h-[50vh] overflow-y-auto">
                  {days.map(([key, list]) => (
                    <div key={key}>
                      <p className="text-xs font-medium text-gray-500 mb-2">{day(`${key}T00:00:00Z`)}</p>
                      <div className="flex flex-wrap gap-2">
                        {list.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => setSlotId(s.id)}
                            aria-pressed={slotId === s.id}
                            className={`px-3 py-1.5 rounded-lg border text-sm transition-colors ${
                              slotId === s.id ? 'bg-teal-600 border-teal-600 text-white' : 'border-gray-200 text-gray-800 hover:border-teal-700'
                            }`}
                          >
                            {time(s.slotDatetime)}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {needsName && (
              <label className="block text-sm text-gray-700">
                {t('yourName')}
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  minLength={2}
                  maxLength={100}
                  className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-gray-900"
                />
              </label>
            )}

            {error && <div className="bg-rose-50 text-rose-700 text-sm rounded-lg p-3">{error}</div>}

            <button
              type="submit"
              disabled={!slotId || busy}
              className="w-full bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-bold py-3 rounded-xl"
            >
              {busy ? t('booking') : t('confirm')}
            </button>
          </form>
        ) : (
          <>
            <p className="text-sm text-gray-600">{t('subtitle')}</p>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('search')}
              aria-label={t('search')}
              className="w-full rounded-xl border border-gray-300 px-4 py-3 text-gray-900 bg-white"
            />
            <div className="flex flex-wrap items-center gap-2">
              {here ? (
                <span className="inline-flex items-center gap-2 rounded-full bg-teal-50 border border-teal-200 px-3 py-1.5 text-sm text-teal-800">
                  📍 {t('nearOn')}
                  <button type="button" onClick={clearNear} className="text-xs font-medium underline">
                    {t('nearOff')}
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={findMe}
                  disabled={locating}
                  className="rounded-full bg-teal-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
                >
                  {locating ? t('locating') : t('nearMe')}
                </button>
              )}
              {govs.length > 1 && (
                <select
                  value={gov}
                  onChange={(e) => setGov(e.target.value)}
                  aria-label={t('governorate')}
                  className={`rounded-full border bg-white px-3 py-1.5 text-sm text-gray-800 ${geoDenied ? 'border-amber-400 ring-2 ring-amber-200' : 'border-gray-300'}`}
                >
                  <option value="">{t('allGovs')}</option>
                  {govs.map((g) => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </select>
              )}
            </div>
            {here && (
              <div role="radiogroup" aria-label={t('within')} className="flex flex-wrap items-center gap-1.5 text-sm">
                <span className="text-gray-600">{t('within')}:</span>
                {[null, ...RADII].map((r) => (
                  <button
                    key={r ?? 'any'}
                    type="button"
                    role="radio"
                    aria-checked={radius === r}
                    onClick={() => setRadius(r)}
                    className={`rounded-full border px-3 py-1 ${radius === r ? 'border-teal-600 bg-teal-600 text-white' : 'border-gray-200 bg-white text-gray-700 hover:border-teal-700'}`}
                  >
                    {r === null ? t('anyKm') : `${r.toLocaleString(locale)} ${t('km')}`}
                  </button>
                ))}
              </div>
            )}
            {geoDenied && <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{t('geoDenied')}</div>}
            {error && <div className="bg-rose-50 text-rose-700 text-sm rounded-lg p-3">{error}</div>}
            {doctors === null ? (
              <p className="text-sm text-gray-500">{t('loading')}</p>
            ) : visible.length === 0 ? (
              <div className="bg-white rounded-2xl p-6 text-center text-sm text-gray-500 shadow-card">
                {doctors.length === 0 ? t('empty') : here && radius !== null ? t('noNear') : t('noMatch')}
              </div>
            ) : (
              <ul className="space-y-3">
                {visible.map((d) => (
                  <li key={d.id}>
                    <button
                      type="button"
                      onClick={() => void pick(d)}
                      className="w-full text-start bg-white rounded-xl border border-gray-200 p-4 hover:border-teal-700 transition-colors"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="font-bold text-gray-900"><bdi>{doctorName(d)}</bdi></p>
                          <p className="text-sm text-gray-600">
                            {[lang === 'en' ? (d.specialty_en ?? d.specialty_ar) : d.specialty_ar, lang === 'en' ? (d.clinic_en ?? d.clinic_ar) : d.clinic_ar]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        </div>
                        {(() => {
                          const fees = (d.places ?? []).map((p) => p.fee_egp).filter((f): f is number => f != null);
                          const several = (d.places ?? []).length > 1 && fees.length > 0;
                          const fee = several ? Math.min(...fees) : d.fee_egp;
                          return fee != null ? (
                            <p className="text-sm text-gray-700 whitespace-nowrap">
                              {t('fee')}: {several && fees.some((f) => f !== fee) ? `${t('from')} ` : ''}
                              {fee.toLocaleString(locale)} {t('egp')}
                            </p>
                          ) : null;
                        })()}
                      </div>
                      {(d.places ?? []).length > 1 && (
                        <p className="mt-1 text-xs text-gray-500">
                          🏥 {(d.places ?? []).length.toLocaleString(locale)} {t('clinics')}:{' '}
                          {(d.places ?? []).map((p) => placeWhere(p, lang) || p.name_ar).join(' · ')}
                        </p>
                      )}
                      {d.distance_km != null && (
                        <p className="mt-1 text-xs font-medium text-gray-700">
                          📍{' '}
                          {lang === 'ar'
                            ? `${t('away')} ${d.distance_km.toLocaleString(locale)} ${t('km')}`
                            : `${d.distance_km.toLocaleString(locale)} ${t('km')} ${t('away')}`}
                          {(() => {
                            const p = (d.places ?? []).find((x) => x.id === d.nearest_place_id);
                            return p && (d.places ?? []).length > 1 ? ` · ${lang === 'en' ? p.name_en || p.name_ar : p.name_ar}` : '';
                          })()}
                        </p>
                      )}
                      <p className="mt-2 text-xs text-teal-700">
                        {t('nextSlot')}: {day(d.next_slot)} · {time(d.next_slot)}
                      </p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <a href={`/${lang}/chat`} className="block text-center text-sm font-medium text-teal-700 hover:underline pt-2">
              {t('triage')}
            </a>
          </>
        )}
      </div>
    </main>
  );
}
