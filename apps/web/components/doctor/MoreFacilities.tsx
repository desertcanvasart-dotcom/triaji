'use client';

import { useEffect, useState } from 'react';
import { adminUrl } from '@/lib/admin-url';

type FacilityType = 'lab' | 'pharmacy' | 'hospital';

interface Facility {
  id: string;
  name_ar: string;
  name_en: string;
  type: FacilityType;
  approved: boolean;
}

const TYPES: Array<{ value: FacilityType; icon: string; ar: string; en: string }> = [
  { value: 'lab', icon: '🔬', ar: 'معمل تحاليل', en: 'Laboratory' },
  { value: 'pharmacy', icon: '💊', ar: 'صيدلية', en: 'Pharmacy' },
  { value: 'hospital', icon: '🏨', ar: 'مستشفى', en: 'Hospital' },
];

const STRINGS = {
  ar: {
    title: 'معمل أو صيدلية أو مستشفى ليك',
    intro: 'عندك منشأة تانية غير العيادة؟ ضيفها هنا وافتحها بنفس الإيميل والباسورد. بنراجع الطلب الأول، وعيادتك بتفضل شغالة عادي.',
    add: '+ إضافة منشأة',
    type: 'نوع المنشأة',
    nameAr: 'اسم المنشأة (بالعربي)',
    nameEn: 'اسم المنشأة (بالإنجليزي، اختياري)',
    submit: 'إرسال الطلب',
    submitting: 'جاري الإرسال...',
    cancel: 'إلغاء',
    waiting: 'تحت المراجعة',
    open: 'افتح لوحة التحكم',
    sent: 'استلمنا طلبك. هنبعتلك إيميل لما المنشأة تتفعّل.',
    failed: 'حصل خطأ، حاول تاني',
  },
  en: {
    title: 'Your own lab, pharmacy or hospital',
    intro: 'Do you run another facility besides your clinic? Add it here and open it with the same email and password. We review the request first, and your clinic keeps working as usual.',
    add: '+ Add a facility',
    type: 'Facility type',
    nameAr: 'Facility name (Arabic)',
    nameEn: 'Facility name (English, optional)',
    submit: 'Send request',
    submitting: 'Sending…',
    cancel: 'Cancel',
    waiting: 'Under review',
    open: 'Open dashboard',
    sent: 'We received your request. We will email you when the facility is active.',
    failed: 'Something went wrong, please try again',
  },
};

const inputCls =
  'w-full px-4 py-2.5 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-teal-500 outline-none transition-colors';

/** The facilities a clinic owner runs besides the clinic, with the form to ask for one more. */
export default function MoreFacilities({ locale }: { locale: 'ar' | 'en' }) {
  const t = STRINGS[locale];
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [canAdd, setCanAdd] = useState(false);
  const [adding, setAdding] = useState(false);
  const [type, setType] = useState<FacilityType>('lab');
  const [nameAr, setNameAr] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  useEffect(() => {
    fetch(`/api/doctor/facilities?locale=${locale}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        setFacilities(d?.facilities ?? []);
        setCanAdd(!!d?.canAdd);
      })
      .catch(() => undefined);
  }, [locale]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/doctor/facilities', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, name_ar: nameAr, name_en: nameEn, locale }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.facility) {
        setError(data?.error ?? t.failed);
        return;
      }
      setFacilities((prev) => [...prev, data.facility]);
      setNameAr('');
      setNameEn('');
      setAdding(false);
      setSent(true);
    } catch {
      setError(t.failed);
    } finally {
      setSubmitting(false);
    }
  }

  if (!canAdd) return null;

  return (
    <div className="mt-4 border-t border-gray-100 pt-4">
      <h3 className="text-sm font-semibold text-navy">{t.title}</h3>
      <p className="mt-1 text-xs text-gray-500">{t.intro}</p>

      {facilities.length > 0 && (
        <ul className="mt-3 space-y-2">
          {facilities.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-gray-200 p-3 text-sm">
              <span aria-hidden>{TYPES.find((x) => x.value === f.type)?.icon}</span>
              <span className="font-semibold text-gray-900">
                {locale === 'ar' ? f.name_ar || f.name_en : f.name_en || f.name_ar}
              </span>
              <span className="text-xs text-gray-500">{TYPES.find((x) => x.value === f.type)?.[locale]}</span>
              {f.approved ? (
                <a
                  href={`${adminUrl()}/open/${f.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ms-auto text-sm font-semibold text-teal-700 hover:underline"
                >
                  {t.open} ↗
                </a>
              ) : (
                <span className="ms-auto rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
                  {t.waiting}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}

      {sent && !adding && (
        <p role="status" className="mt-3 text-sm text-teal-700">
          {t.sent}
        </p>
      )}

      {adding ? (
        <form onSubmit={submit} className="mt-3 space-y-3">
          <label className="block">
            <span className="mb-1 block text-xs text-gray-500">{t.type}</span>
            <select value={type} onChange={(e) => setType(e.target.value as FacilityType)} className={`${inputCls} bg-white`}>
              {TYPES.map((x) => (
                <option key={x.value} value={x.value}>
                  {x[locale]}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-gray-500">{t.nameAr}</span>
            <input value={nameAr} onChange={(e) => setNameAr(e.target.value)} dir="rtl" required minLength={3} maxLength={150} className={inputCls} />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-gray-500">{t.nameEn}</span>
            <input value={nameEn} onChange={(e) => setNameEn(e.target.value)} dir="ltr" maxLength={150} className={inputCls} />
          </label>
          {error && (
            <p role="alert" className="text-xs text-rose-600">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-teal-600 px-6 py-2.5 text-sm font-medium text-white transition-colors hover:bg-teal-700 disabled:opacity-50"
            >
              {submitting ? t.submitting : t.submit}
            </button>
            <button
              type="button"
              onClick={() => {
                setAdding(false);
                setError('');
              }}
              className="rounded-lg px-4 py-2.5 text-sm font-medium text-gray-600 hover:bg-gray-50"
            >
              {t.cancel}
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          onClick={() => {
            setAdding(true);
            setSent(false);
          }}
          className="mt-3 rounded-lg border border-teal-200 px-4 py-2 text-sm font-semibold text-teal-700 hover:bg-teal-50"
        >
          {t.add}
        </button>
      )}
    </div>
  );
}
