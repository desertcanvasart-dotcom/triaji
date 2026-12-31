'use client';

import { useEffect, useState } from 'react';
import { adminUrl } from '@/lib/admin-url';
import MoreFacilities from './MoreFacilities';

interface ClinicTenant {
  id: string;
  name_ar: string;
  name_en: string;
  slug: string;
  tier: string;
  is_primary?: boolean;
}

const STRINGS = {
  ar: {
    title: 'منشآتي على دكتور تريو',
    affiliationsIntro: 'حسابك مرتبط بالمنشآت دي:',
    primaryBadge: 'الرئيسية',
    manageHint: 'لو عندك عيادة خاصة، تقدر تديرها (المواعيد، الاستقبال، الفواتير) من لوحة تحكم دكتور تريو للمنشآت بنفس بيانات الدخول.',
    intro: 'لسه معندكش عيادة خاصة على دكتور تريو؟ أنشئ صفحة لعيادتك ولوحة تحكم خاصة بيها — حتى لو بتشتغل في مستشفى أو عيادة تانية.',
    nameLabel: 'اسم العيادة (بالعربي)',
    nameEnLabel: 'اسم العيادة (بالإنجليزي — اختياري)',
    addressLabel: 'عنوان العيادة (اختياري)',
    submit: 'إنشاء العيادة',
    submitting: 'جاري الإنشاء...',
    nameRequired: 'اسم العيادة مطلوب',
    success: 'تم إنشاء عيادتك! تقدر دلوقتي تديرها من لوحة تحكم المنشآت بنفس بيانات دخولك.',
    openDashboard: 'افتح لوحة تحكم العيادة',
    openHint: 'الاستقبال والطابور والفواتير والباقات والموظفين. بتفتح في صفحة جديدة، وبتدخل بنفس الإيميل والباسورد.',
    clinicFirst: 'بعد ما تنشئ عيادتك، تقدر تضيف معمل أو صيدلية أو مستشفى من نفس الصفحة دي.',
    loading: 'جاري التحميل...',
    unavailable: 'مقدرناش نحمّل منشآتك. حدّث الصفحة وحاول تاني.',
  },
  en: {
    title: 'My facilities on DoctorTrio',
    affiliationsIntro: 'Your account is linked to these facilities:',
    primaryBadge: 'Primary',
    manageHint: 'If you own a clinic, manage it (appointments, reception, billing) from the DoctorTrio provider dashboard with this same login.',
    intro: 'No clinic of your own on DoctorTrio yet? Create your clinic page and its own admin dashboard — even if you also work at a hospital or another clinic.',
    nameLabel: 'Clinic name (Arabic)',
    nameEnLabel: 'Clinic name (English — optional)',
    addressLabel: 'Clinic address (optional)',
    submit: 'Create clinic',
    submitting: 'Creating…',
    nameRequired: 'Clinic name is required',
    success: 'Your clinic is live! You can now manage it from the provider dashboard with this same login.',
    openDashboard: 'Open clinic dashboard',
    openHint: 'Reception, queue, billing, packages and staff. Opens in a new tab; sign in with the same email and password.',
    clinicFirst: 'Once you have created your clinic, you can add a lab, pharmacy or hospital on this same page.',
    loading: 'Loading…',
    unavailable: 'We could not load your facilities. Refresh the page and try again.',
  },
} as const;

/** @param ownPage it is the whole page (My facilities), so it never shows nothing. */
export default function MyClinicSection({ locale, ownPage = false }: { locale: 'ar' | 'en'; ownPage?: boolean }) {
  const t = STRINGS[locale];
  const [loading, setLoading] = useState(true);
  const [clinics, setClinics] = useState<ClinicTenant[]>([]);
  const [canCreate, setCanCreate] = useState(false);
  const [ownedId, setOwnedId] = useState<string | null>(null);
  const [nameAr, setNameAr] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [address, setAddress] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState(false);

  useEffect(() => {
    fetch('/api/doctor/clinic')
      .then((r) => (r.ok ? r.json() : { clinics: [], canCreate: false }))
      .then((d) => {
        setClinics(d.clinics ?? (d.clinic ? [d.clinic] : []));
        setCanCreate(!!d.canCreate);
        setOwnedId(d.owned_tenant_id ?? null);
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!nameAr.trim()) {
      setError(t.nameRequired);
      return;
    }
    setSubmitting(true);
    const res = await fetch('/api/doctor/clinic', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clinic_name_ar: nameAr.trim(),
        clinic_name_en: nameEn.trim() || undefined,
        address_ar: address.trim() || undefined,
      }),
    });
    const data = await res.json();
    setSubmitting(false);
    if (!res.ok) {
      setError(data.error ?? 'Error');
      return;
    }
    setClinics((prev) => [...prev, data.clinic]);
    setCanCreate(false);
    setOwnedId(data.clinic?.id ?? 'unknown');
    setCreated(true);
  }

  if (loading || (clinics.length === 0 && !canCreate)) {
    if (!ownPage) return null;
    return (
      <p role="status" className="rounded-lg bg-white p-4 text-sm text-gray-600 shadow-card">
        {loading ? t.loading : t.unavailable}
      </p>
    );
  }

  return (
    <div className="bg-white rounded-lg p-4 shadow-card">
      <h2 className="text-sm font-semibold text-navy mb-3">{t.title}</h2>

      {clinics.length > 0 && (
        <div className="mb-3">
          {created && <p className="text-sm text-teal-700 mb-2">{t.success}</p>}
          <p className="text-sm text-gray-700 mb-2">{t.affiliationsIntro}</p>
          <ul className="space-y-1.5">
            {clinics.map((c) => (
              <li key={c.id} className="flex items-center gap-2 text-sm">
                <span className="font-semibold text-gray-900">
                  {locale === 'ar' ? c.name_ar || c.name_en : c.name_en || c.name_ar}
                </span>
                {c.is_primary && (
                  <span className="text-[10px] font-medium bg-teal-50 text-teal-700 border border-teal-200 rounded-full px-2 py-0.5">
                    {t.primaryBadge}
                  </span>
                )}
              </li>
            ))}
          </ul>
          {ownedId ? (
            <div className="mt-3 rounded-xl border border-teal-200 bg-teal-50 p-3">
              <a
                href={`${adminUrl()}${ownedId === 'unknown' ? '/clinic/dashboard' : `/open/${ownedId}`}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700"
              >
                🏥 {t.openDashboard} ↗
              </a>
              <p className="text-xs text-teal-800 mt-2">{t.openHint}</p>
            </div>
          ) : (
            <p className="text-xs text-gray-500 mt-2">{t.manageHint}</p>
          )}
        </div>
      )}

      {ownedId && <MoreFacilities locale={locale} />}

      {canCreate && (
        <form onSubmit={submit} className="space-y-3">
          <p className="text-xs text-gray-500">{t.intro}</p>
          {ownPage && <p className="text-xs text-gray-500">{t.clinicFirst}</p>}
          <div>
            <p className="text-xs text-gray-500 mb-1">{t.nameLabel}</p>
            <input
              value={nameAr}
              onChange={(e) => setNameAr(e.target.value)}
              dir="rtl"
              className="w-full px-4 py-2.5 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-teal-500 outline-none transition-colors"
            />
          </div>
          <div>
            <p className="text-xs text-gray-500 mb-1">{t.nameEnLabel}</p>
            <input
              value={nameEn}
              onChange={(e) => setNameEn(e.target.value)}
              dir="ltr"
              className="w-full px-4 py-2.5 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-teal-500 outline-none transition-colors"
            />
          </div>
          <div>
            <p className="text-xs text-gray-500 mb-1">{t.addressLabel}</p>
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              dir={locale === 'ar' ? 'rtl' : 'ltr'}
              className="w-full px-4 py-2.5 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-500 focus:border-teal-500 outline-none transition-colors"
            />
          </div>
          {error && <p className="text-xs text-rose-600">{error}</p>}
          <button
            type="submit"
            disabled={submitting}
            className="px-6 py-2.5 text-sm font-medium text-white bg-teal-600 hover:bg-teal-700 rounded-lg transition-colors disabled:opacity-50"
          >
            {submitting ? t.submitting : t.submit}
          </button>
        </form>
      )}
    </div>
  );
}
