'use client';

import { useCallback, useEffect, useState } from 'react';
import type { DoctorLocation, WeekHours } from '@/lib/doctor/locations';

/**
 * عياداتي: the places where the doctor works (migration 094).
 * List, add, edit, make main, turn off, delete. The main place is what
 * patients see today; later stages let them book each place.
 */

type Lang = 'ar' | 'en';
type Day = '0' | '1' | '2' | '3' | '4' | '5' | '6';
const DAYS: Day[] = ['6', '0', '1', '2', '3', '4', '5']; // Saturday first, as Egyptian clinics count the week

interface Governorate {
  id: string;
  name_ar: string;
  name_en: string | null;
}

interface Facility {
  id: string;
  name_ar: string;
  name_en: string | null;
}

interface Draft {
  tenant_id: string;
  name_ar: string;
  name_en: string;
  address_ar: string;
  address_en: string;
  phone: string;
  governorate_id: string;
  area_ar: string;
  lat: string;
  lng: string;
  visit_fee_egp: string;
  follow_up_fee_egp: string;
  patients_per_slot: number;
  hours: WeekHours;
}

const T = {
  title: { ar: 'عياداتي', en: 'My clinics' },
  subtitle: {
    ar: 'الأماكن اللي بتكشف فيها: العنوان والخريطة والأسعار ومواعيد العمل لكل عيادة.',
    en: 'The places you work: address, map, prices and working hours for each clinic.',
  },
  of: { ar: 'من', en: 'of' },
  add: { ar: '+ إضافة عيادة', en: '+ Add a clinic' },
  main: { ar: 'الرئيسية', en: 'Main' },
  off: { ar: 'مقفولة', en: 'Off' },
  mainHint: {
    ar: 'الروشتة بيتطبع عليها عنوان العيادة اللي الزيارة فيها. الرئيسية بتتختار لوحدها لما متحددش عيادة.',
    en: 'Prescriptions print the clinic of that visit. The main clinic is used when no clinic is chosen.',
  },
  edit: { ar: 'تعديل', en: 'Edit' },
  makeMain: { ar: 'اجعلها الرئيسية', en: 'Make main' },
  turnOff: { ar: 'إيقاف', en: 'Turn off' },
  turnOn: { ar: 'تشغيل', en: 'Turn on' },
  remove: { ar: 'حذف', en: 'Delete' },
  confirmRemove: { ar: 'تمسح العيادة دي؟', en: 'Delete this clinic?' },
  map: { ar: 'على الخريطة', en: 'On the map' },
  noPin: { ar: 'مفيش مكان على الخريطة', en: 'No map pin' },
  visit: { ar: 'كشف', en: 'Visit' },
  followUp: { ar: 'إعادة', en: 'Follow-up' },
  perSlot: { ar: 'مرضى في الموعد', en: 'patients per slot' },
  closed: { ar: 'مقفول', en: 'Closed' },
  noHours: { ar: 'مواعيد العمل مش متسجلة', en: 'No working hours yet' },
  egp: { ar: 'ج.م', en: 'EGP' },
  // editor
  facility: { ar: 'العيادة دي جوه منشأة على دكتور تريو؟', en: 'Is this clinic inside a facility on DoctorTrio?' },
  noFacility: { ar: 'لأ، عيادة مستقلة', en: 'No, it is separate' },
  oldFacility: { ar: 'المنشأة الحالية', en: 'Current facility' },
  facilityHint: {
    ar: 'صفحة المنشأة بتعرض للمرضى مواعيد وسعر العيادة دي بس.',
    en: "The facility's page then shows patients this clinic's times and price only.",
  },
  newTitle: { ar: 'عيادة جديدة', en: 'New clinic' },
  editTitle: { ar: 'تعديل العيادة', en: 'Edit clinic' },
  nameAr: { ar: 'اسم العيادة', en: 'Clinic name (Arabic)' },
  nameEn: { ar: 'الاسم بالإنجليزي (اختياري)', en: 'Clinic name (English)' },
  addressAr: { ar: 'العنوان', en: 'Address (Arabic)' },
  addressEn: { ar: 'العنوان بالإنجليزي (اختياري)', en: 'Address (English)' },
  phone: { ar: 'تليفون العيادة', en: 'Clinic phone' },
  governorate: { ar: 'المحافظة', en: 'Governorate' },
  choose: { ar: 'اختار...', en: 'Choose...' },
  area: { ar: 'المنطقة / الحي', en: 'Area' },
  pin: { ar: 'مكان العيادة على الخريطة', en: 'Map pin' },
  lat: { ar: 'خط العرض', en: 'Latitude' },
  lng: { ar: 'خط الطول', en: 'Longitude' },
  useMine: { ar: '📍 استخدم موقعي الحالي', en: '📍 Use my current location' },
  locating: { ar: 'بنحدد مكانك…', en: 'Finding you…' },
  noGeo: { ar: 'مقدرناش نحدد مكانك. اسمح للمتصفح بالموقع أو اكتب الأرقام.', en: 'Could not get your location. Allow location access or type the numbers.' },
  check: { ar: 'اتأكد على الخريطة ↗', en: 'Check on the map ↗' },
  pinHint: {
    ar: 'افتح جوجل ماب، دوس مطوّل على مكان العيادة وانسخ الرقمين.',
    en: 'In Google Maps, long-press the clinic and copy the two numbers.',
  },
  prices: { ar: 'الأسعار', en: 'Prices' },
  visitFee: { ar: 'سعر الكشف', en: 'Visit price' },
  followFee: { ar: 'سعر الإعادة', en: 'Follow-up price' },
  perSlotLabel: { ar: 'عدد المرضى في الموعد الواحد', en: 'Patients per slot' },
  hours: { ar: 'مواعيد العمل', en: 'Working hours' },
  from: { ar: 'من', en: 'From' },
  to: { ar: 'إلى', en: 'To' },
  applyAll: { ar: 'طبّق على كل الأيام', en: 'Apply to all days' },
  save: { ar: 'حفظ', en: 'Save' },
  saving: { ar: 'جاري الحفظ...', en: 'Saving...' },
  cancel: { ar: 'إلغاء', en: 'Cancel' },
  saved: { ar: 'اتحفظ', en: 'Saved' },
  failed: { ar: 'حصل خطأ، حاول تاني', en: 'Something went wrong, please try again' },
} as const;

const DAY_NAMES: Record<Day, { ar: string; en: string }> = {
  '6': { ar: 'السبت', en: 'Saturday' },
  '0': { ar: 'الأحد', en: 'Sunday' },
  '1': { ar: 'الاثنين', en: 'Monday' },
  '2': { ar: 'الثلاثاء', en: 'Tuesday' },
  '3': { ar: 'الأربعاء', en: 'Wednesday' },
  '4': { ar: 'الخميس', en: 'Thursday' },
  '5': { ar: 'الجمعة', en: 'Friday' },
};

const emptyDraft = (): Draft => ({
  tenant_id: '',
  name_ar: '',
  name_en: '',
  address_ar: '',
  address_en: '',
  phone: '',
  governorate_id: '',
  area_ar: '',
  lat: '',
  lng: '',
  visit_fee_egp: '',
  follow_up_fee_egp: '',
  patients_per_slot: 1,
  hours: {},
});

const toDraft = (l: DoctorLocation): Draft => ({
  tenant_id: l.tenant_id ?? '',
  name_ar: l.name_ar,
  name_en: l.name_en ?? '',
  address_ar: l.address_ar ?? '',
  address_en: l.address_en ?? '',
  phone: l.phone ?? '',
  governorate_id: l.governorate_id ?? '',
  area_ar: l.area_ar ?? '',
  lat: l.lat != null ? String(l.lat) : '',
  lng: l.lng != null ? String(l.lng) : '',
  visit_fee_egp: l.visit_fee_egp != null ? String(l.visit_fee_egp) : '',
  follow_up_fee_egp: l.follow_up_fee_egp != null ? String(l.follow_up_fee_egp) : '',
  patients_per_slot: l.patients_per_slot,
  hours: l.hours ?? {},
});

const latin = (s: string) =>
  s.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x06f0)).replace(/٫/g, '.');

const mapUrl = (lat: number | string, lng: number | string) => `https://www.google.com/maps?q=${lat},${lng}`;

export default function DoctorClinics({ lang }: { lang: Lang }) {
  const t = (k: keyof typeof T) => T[k][lang];
  const isRtl = lang === 'ar';
  const nf = (v: number) => v.toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-US', { maximumFractionDigits: 2 });

  const [places, setPlaces] = useState<DoctorLocation[] | null>(null);
  const [govs, setGovs] = useState<Governorate[]>([]);
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [max, setMax] = useState(5);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [editing, setEditing] = useState<{ id: string | null; draft: Draft } | null>(null);
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await fetch(`/api/doctor/locations?locale=${lang}`, { cache: 'no-store' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || T.failed[lang]);
      setPlaces(body.locations as DoctorLocation[]);
      setGovs((body.governorates as Governorate[]) ?? []);
      setFacilities((body.facilities as Facility[]) ?? []);
      if (typeof body.max === 'number') setMax(body.max);
    } catch (e) {
      setError(e instanceof Error ? e.message : T.failed[lang]);
    }
  }, [lang]);

  useEffect(() => {
    void load();
  }, [load]);

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2500);
  };

  const govName = (id: string | null) => {
    const g = govs.find((x) => x.id === id);
    return g ? (lang === 'en' ? g.name_en || g.name_ar : g.name_ar) : '';
  };

  const facilityName = (id: string | null) => {
    const f = facilities.find((x) => x.id === id);
    return f ? (lang === 'en' ? f.name_en || f.name_ar : f.name_ar) : '';
  };

  function setDraft(patch: Partial<Draft>) {
    setEditing((e) => (e ? { ...e, draft: { ...e.draft, ...patch } } : e));
  }

  function setDay(day: Day, value: { from: string; to: string } | null) {
    setEditing((e) => {
      if (!e) return e;
      const hours = { ...e.draft.hours };
      if (value) hours[day] = value;
      else delete hours[day];
      return { ...e, draft: { ...e.draft, hours } };
    });
  }

  function applyToAll(day: Day) {
    const v = editing?.draft.hours[day];
    if (!v) return;
    setEditing((e) => {
      if (!e) return e;
      const hours: WeekHours = {};
      for (const d of DAYS) hours[d] = { ...v };
      return { ...e, draft: { ...e.draft, hours } };
    });
  }

  function useMyLocation() {
    if (!navigator.geolocation) return setError(T.noGeo[lang]);
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setDraft({ lat: pos.coords.latitude.toFixed(6), lng: pos.coords.longitude.toFixed(6) });
        setLocating(false);
      },
      () => {
        setError(T.noGeo[lang]);
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 15000 }
    );
  }

  async function save() {
    if (!editing) return;
    setSaving(true);
    setError('');
    const d = editing.draft;
    const payload = {
      locale: lang,
      tenant_id: d.tenant_id || null,
      name_ar: d.name_ar,
      name_en: d.name_en,
      address_ar: d.address_ar,
      address_en: d.address_en,
      phone: latin(d.phone),
      governorate_id: d.governorate_id || null,
      area_ar: d.area_ar,
      lat: latin(d.lat).trim(),
      lng: latin(d.lng).trim(),
      visit_fee_egp: latin(d.visit_fee_egp).trim(),
      follow_up_fee_egp: latin(d.follow_up_fee_egp).trim(),
      patients_per_slot: d.patients_per_slot,
      hours: d.hours,
    };
    try {
      const res = await fetch(editing.id ? `/api/doctor/locations/${editing.id}` : '/api/doctor/locations', {
        method: editing.id ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || T.failed[lang]);
      setEditing(null);
      flash(T.saved[lang]);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : T.failed[lang]);
    } finally {
      setSaving(false);
    }
  }

  async function act(id: string, change: Record<string, unknown> | 'delete') {
    if (change === 'delete' && !window.confirm(T.confirmRemove[lang])) return;
    setBusyId(id);
    setError('');
    try {
      const res =
        change === 'delete'
          ? await fetch(`/api/doctor/locations/${id}?locale=${lang}`, { method: 'DELETE' })
          : await fetch(`/api/doctor/locations/${id}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ ...change, locale: lang }),
            });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || T.failed[lang]);
      flash(T.saved[lang]);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : T.failed[lang]);
    } finally {
      setBusyId(null);
    }
  }

  const input =
    'w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-sm focus:border-teal-500 focus:bg-white focus:outline-none';
  const label = 'mb-1 block text-xs font-medium text-gray-600';

  const hoursSummary = (h: WeekHours) => {
    const open = DAYS.filter((d) => h[d]);
    if (open.length === 0) return t('noHours');
    return open.map((d, i) => (
      <span key={d}>
        {i > 0 && ' · '}
        {DAY_NAMES[d][lang]}{' '}
        <bdi dir="ltr">
          {h[d]!.from}–{h[d]!.to}
        </bdi>
      </span>
    ));
  };

  const editor = editing && (
    <div className="space-y-5 rounded-2xl bg-white p-5 shadow-card" role="region" aria-label={editing.id ? t('editTitle') : t('newTitle')}>
      <h2 className="text-lg font-bold text-navy">{editing.id ? t('editTitle') : t('newTitle')}</h2>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className={label}>{t('nameAr')} *</span>
          <input value={editing.draft.name_ar} onChange={(e) => setDraft({ name_ar: e.target.value })} maxLength={80} className={input} />
        </label>
        <label className="block">
          <span className={label}>{t('nameEn')}</span>
          <input value={editing.draft.name_en} onChange={(e) => setDraft({ name_en: e.target.value })} maxLength={80} dir="ltr" className={input} />
        </label>
        <label className="block sm:col-span-2">
          <span className={label}>{t('addressAr')}</span>
          <input value={editing.draft.address_ar} onChange={(e) => setDraft({ address_ar: e.target.value })} maxLength={300} className={input} />
        </label>
        <label className="block sm:col-span-2">
          <span className={label}>{t('addressEn')}</span>
          <input value={editing.draft.address_en} onChange={(e) => setDraft({ address_en: e.target.value })} maxLength={300} dir="ltr" className={input} />
        </label>
        <label className="block">
          <span className={label}>{t('governorate')}</span>
          <select value={editing.draft.governorate_id} onChange={(e) => setDraft({ governorate_id: e.target.value })} className={input}>
            <option value="">{t('choose')}</option>
            {govs.map((g) => (
              <option key={g.id} value={g.id}>
                {lang === 'en' ? g.name_en || g.name_ar : g.name_ar}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className={label}>{t('area')}</span>
          <input value={editing.draft.area_ar} onChange={(e) => setDraft({ area_ar: e.target.value })} maxLength={80} className={input} />
        </label>
        <label className="block">
          <span className={label}>{t('phone')}</span>
          <input value={editing.draft.phone} onChange={(e) => setDraft({ phone: e.target.value })} inputMode="tel" dir="ltr" maxLength={30} className={input} />
        </label>
        {(facilities.length > 0 || editing.draft.tenant_id) && (
          <label className="block sm:col-span-2">
            <span className={label}>{t('facility')}</span>
            <select value={editing.draft.tenant_id} onChange={(e) => setDraft({ tenant_id: e.target.value })} className={input}>
              <option value="">{t('noFacility')}</option>
              {editing.draft.tenant_id && !facilityName(editing.draft.tenant_id) && (
                <option value={editing.draft.tenant_id}>{t('oldFacility')}</option>
              )}
              {facilities.map((f) => (
                <option key={f.id} value={f.id}>
                  {lang === 'en' ? f.name_en || f.name_ar : f.name_ar}
                </option>
              ))}
            </select>
            <span className="mt-1 block text-xs text-gray-400">{t('facilityHint')}</span>
          </label>
        )}
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold text-gray-800">{t('pin')}</legend>
        <div className="flex flex-wrap items-end gap-2">
          <label className="block w-36">
            <span className={label}>{t('lat')}</span>
            <input value={editing.draft.lat} onChange={(e) => setDraft({ lat: e.target.value })} inputMode="decimal" dir="ltr" className={input} />
          </label>
          <label className="block w-36">
            <span className={label}>{t('lng')}</span>
            <input value={editing.draft.lng} onChange={(e) => setDraft({ lng: e.target.value })} inputMode="decimal" dir="ltr" className={input} />
          </label>
          <button type="button" onClick={useMyLocation} disabled={locating} className="rounded-xl border border-teal-600 px-3 py-2 text-sm font-medium text-teal-700 hover:bg-teal-50 disabled:opacity-50">
            {locating ? t('locating') : t('useMine')}
          </button>
          {editing.draft.lat && editing.draft.lng && (
            <a href={mapUrl(latin(editing.draft.lat), latin(editing.draft.lng))} target="_blank" rel="noopener noreferrer" className="px-2 py-2 text-sm font-medium text-teal-700 hover:underline">
              {t('check')}
            </a>
          )}
        </div>
        <p className="text-xs text-gray-400">{t('pinHint')}</p>
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold text-gray-800">{t('prices')}</legend>
        <div className="flex flex-wrap items-end gap-3">
          <label className="block w-40">
            <span className={label}>{t('visitFee')} ({t('egp')})</span>
            <input value={editing.draft.visit_fee_egp} onChange={(e) => setDraft({ visit_fee_egp: e.target.value })} inputMode="decimal" dir="ltr" className={input} />
          </label>
          <label className="block w-40">
            <span className={label}>{t('followFee')} ({t('egp')})</span>
            <input value={editing.draft.follow_up_fee_egp} onChange={(e) => setDraft({ follow_up_fee_egp: e.target.value })} inputMode="decimal" dir="ltr" className={input} />
          </label>
          <div>
            <span className={label}>{t('perSlotLabel')}</span>
            <div role="radiogroup" aria-label={t('perSlotLabel')} className="flex gap-1 rounded-xl bg-gray-50 p-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={editing.draft.patients_per_slot === n}
                  onClick={() => setDraft({ patients_per_slot: n })}
                  className={`h-8 w-8 rounded-lg text-sm font-semibold ${editing.draft.patients_per_slot === n ? 'bg-teal-600 text-white' : 'text-gray-700 hover:bg-white'}`}
                >
                  {nf(n)}
                </button>
              ))}
            </div>
          </div>
        </div>
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold text-gray-800">{t('hours')}</legend>
        <div className="divide-y divide-gray-50 rounded-xl border border-gray-100">
          {DAYS.map((d) => {
            const h = editing.draft.hours[d];
            return (
              <div key={d} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
                <label className="flex w-28 items-center gap-2">
                  <input
                    type="checkbox"
                    checked={!!h}
                    onChange={(e) => setDay(d, e.target.checked ? { from: '17:00', to: '21:00' } : null)}
                    className="h-4 w-4 accent-teal-600"
                  />
                  <span className="font-medium text-gray-800">{DAY_NAMES[d][lang]}</span>
                </label>
                {h ? (
                  <>
                    <label className="flex items-center gap-1 text-xs text-gray-500">
                      {t('from')}
                      <input type="time" value={h.from} onChange={(e) => setDay(d, { ...h, from: e.target.value })} className="rounded-lg border border-gray-200 px-2 py-1 text-sm" />
                    </label>
                    <label className="flex items-center gap-1 text-xs text-gray-500">
                      {t('to')}
                      <input type="time" value={h.to} onChange={(e) => setDay(d, { ...h, to: e.target.value })} className="rounded-lg border border-gray-200 px-2 py-1 text-sm" />
                    </label>
                    <button type="button" onClick={() => applyToAll(d)} className="text-xs font-medium text-teal-700 hover:underline">
                      {t('applyAll')}
                    </button>
                  </>
                ) : (
                  <span className="text-xs text-gray-400">{t('closed')}</span>
                )}
              </div>
            );
          })}
        </div>
      </fieldset>

      <div className="flex gap-2">
        <button type="button" onClick={() => void save()} disabled={saving || !editing.draft.name_ar.trim()} className="rounded-xl bg-teal-600 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-40">
          {saving ? t('saving') : t('save')}
        </button>
        <button type="button" onClick={() => setEditing(null)} className="rounded-xl border border-gray-200 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">
          {t('cancel')}
        </button>
      </div>
    </div>
  );

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="space-y-6 font-cairo">
      <div className="relative overflow-hidden rounded-3xl bg-brand-gradient p-5 text-white shadow-raised sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold text-white">
              <span aria-hidden>🏥</span>
              {t('title')}
            </h1>
            <p className="mt-1 text-sm text-white/85">{t('subtitle')}</p>
          </div>
          {places && (
            <button
              type="button"
              onClick={() => setEditing({ id: null, draft: emptyDraft() })}
              disabled={places.length >= max || !!editing}
              className="rounded-xl bg-white px-4 py-2 text-sm font-semibold text-teal-800 shadow hover:bg-teal-50 disabled:opacity-50"
            >
              {t('add')} <span className="text-xs font-normal">({nf(places.length)} {t('of')} {nf(max)})</span>
            </button>
          )}
        </div>
      </div>

      {toast && <p className="rounded-xl bg-teal-50 p-3 text-sm text-teal-800">✓ {toast}</p>}
      {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}

      {editing && !editing.id && editor}

      {places === null ? (
        !error && <div className="h-40 animate-pulse rounded-2xl bg-gray-100" />
      ) : (
        <div className="space-y-4">
          <p className="text-xs text-gray-500">{t('mainHint')}</p>
          {places.map((p) =>
            editing?.id === p.id ? (
              <div key={p.id}>{editor}</div>
            ) : (
              <article key={p.id} className={`rounded-2xl bg-white p-5 shadow-card ${p.is_active ? '' : 'opacity-60'}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <h2 className="flex flex-wrap items-center gap-2 text-lg font-bold text-navy">
                      <bdi>{p.name_ar}</bdi>
                      {p.is_main && <span className="rounded-full bg-teal-600 px-2 py-0.5 text-xs font-semibold text-white">{t('main')}</span>}
                      {!p.is_active && <span className="rounded-full bg-gray-200 px-2 py-0.5 text-xs font-semibold text-gray-600">{t('off')}</span>}
                    </h2>
                    {facilityName(p.tenant_id) && (
                      <p className="text-sm font-medium text-teal-700">
                        🏥 <bdi>{facilityName(p.tenant_id)}</bdi>
                      </p>
                    )}
                    <p className="text-sm text-gray-700">
                      {[p.address_ar, p.area_ar, govName(p.governorate_id)].filter(Boolean).join('، ') || '—'}
                    </p>
                    <p className="text-sm text-gray-500">
                      {p.phone && (
                        <>
                          ☎ <span dir="ltr">{p.phone}</span> ·{' '}
                        </>
                      )}
                      {p.lat != null && p.lng != null ? (
                        <a href={mapUrl(p.lat, p.lng)} target="_blank" rel="noopener noreferrer" className="font-medium text-teal-700 hover:underline">
                          📍 {t('map')}
                        </a>
                      ) : (
                        <span className="text-gray-400">{t('noPin')}</span>
                      )}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 text-sm">
                    <span className="rounded-xl bg-gray-50 px-3 py-1.5">
                      {t('visit')}: <b>{p.visit_fee_egp != null ? `${nf(p.visit_fee_egp)} ${t('egp')}` : '—'}</b>
                    </span>
                    <span className="rounded-xl bg-gray-50 px-3 py-1.5">
                      {t('followUp')}: <b>{p.follow_up_fee_egp != null ? `${nf(p.follow_up_fee_egp)} ${t('egp')}` : '—'}</b>
                    </span>
                    <span className="rounded-xl bg-gray-50 px-3 py-1.5">
                      <b>{nf(p.patients_per_slot)}</b> {t('perSlot')}
                    </span>
                  </div>
                </div>
                <p className="mt-3 text-xs text-gray-500">🕒 {hoursSummary(p.hours ?? {})}</p>
                <div className="mt-4 flex flex-wrap gap-2 border-t border-gray-50 pt-3">
                  <button type="button" disabled={!!editing || busyId === p.id} onClick={() => setEditing({ id: p.id, draft: toDraft(p) })} className="rounded-lg px-3 py-1.5 text-sm font-medium text-teal-700 hover:bg-teal-50 disabled:opacity-40">
                    {t('edit')}
                  </button>
                  {!p.is_main && (
                    <>
                      <button type="button" disabled={!!editing || busyId === p.id} onClick={() => void act(p.id, { make_main: true })} className="rounded-lg px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-40">
                        {t('makeMain')}
                      </button>
                      <button type="button" disabled={!!editing || busyId === p.id} onClick={() => void act(p.id, { is_active: !p.is_active })} className="rounded-lg px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-40">
                        {p.is_active ? t('turnOff') : t('turnOn')}
                      </button>
                      <button type="button" disabled={!!editing || busyId === p.id} onClick={() => void act(p.id, 'delete')} className="rounded-lg px-3 py-1.5 text-sm font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-40">
                        {t('remove')}
                      </button>
                    </>
                  )}
                </div>
              </article>
            )
          )}
        </div>
      )}
    </div>
  );
}
