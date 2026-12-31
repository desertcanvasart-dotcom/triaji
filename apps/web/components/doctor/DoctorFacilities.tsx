import MyClinicSection from '@/components/doctor/MyClinicSection';
import { PageHeader } from '@/components/ui/kit';

const T = {
  ar: { title: 'منشآتي', subtitle: 'عيادتك، وأي معمل أو صيدلية أو مستشفى بتديرهم بنفس الحساب.' },
  en: { title: 'My facilities', subtitle: 'Your clinic, and any lab, pharmacy or hospital you run with the same login.' },
};

/** The facilities one login runs, and where a doctor asks to add another. */
export default function DoctorFacilities({ lang }: { lang: 'ar' | 'en' }) {
  return (
    <div dir={lang === 'ar' ? 'rtl' : 'ltr'} className="space-y-6 font-cairo">
      <PageHeader icon="🏢" title={T[lang].title} subtitle={T[lang].subtitle} />
      <MyClinicSection locale={lang} ownPage />
    </div>
  );
}
