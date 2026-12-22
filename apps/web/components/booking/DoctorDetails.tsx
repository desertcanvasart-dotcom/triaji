import type { MatchedDoctor } from '@triaji/shared/types';
import type { Lang } from '@triaji/shared/i18n';

const t = {
  about: { ar: 'عن الدكتور', en: 'About the doctor' },
  experience: { ar: 'سنوات الخبرة', en: 'Years of experience' },
  languages: { ar: 'اللغات', en: 'Languages' },
  clinics: { ar: 'أماكن الكشف', en: 'Where you will be seen' },
  map: { ar: 'افتح على الخريطة', en: 'Open in maps' },
} as const;

/** "ar" → "Arabic". Something that is not a language code is shown as it was typed. */
function languageName(code: string, lang: Lang): string {
  try {
    return new Intl.DisplayNames([lang], { type: 'language' }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** What the card has no room for. Rows with nothing entered are left out. */
export default function DoctorDetails({ id, doctor, lang }: { id: string; doctor: MatchedDoctor; lang: Lang }) {
  const pick = (ar: string | null | undefined, en: string | null | undefined) => (lang === 'en' && en) || ar || '';
  const comma = lang === 'en' ? ', ' : '، ';
  const bio = pick(doctor.bioAr, doctor.bioEn) || doctor.bioEn;
  const places = doctor.places?.length
    ? doctor.places.map((p) => ({
        id: p.id,
        name: pick(p.nameAr, p.nameEn),
        where: [pick(p.addressAr, p.addressEn), p.areaAr, pick(p.governorateNameAr, p.governorateNameEn)]
          .filter(Boolean)
          .join(comma),
        mapUrl: p.mapUrl,
      }))
    : [{
        id: 'main',
        name: '',
        where: [
          pick(doctor.clinicAddressAr, doctor.clinicAddressEn),
          pick(doctor.governorateNameAr, doctor.governorateNameEn),
        ].filter(Boolean).join(comma),
        mapUrl: null,
      }];

  return (
    <dl id={id} className="mt-4 border-t border-gray-100 pt-3 space-y-3 text-sm text-gray-700">
      {bio && (
        <div>
          <dt className="font-semibold text-gray-900">{t.about[lang]}</dt>
          <dd dir="auto" className="whitespace-pre-line">{bio}</dd>
        </div>
      )}
      {!!doctor.yearsOfExperience && (
        <div>
          <dt className="font-semibold text-gray-900">{t.experience[lang]}</dt>
          <dd>{doctor.yearsOfExperience}</dd>
        </div>
      )}
      {doctor.languages.length > 0 && (
        <div>
          <dt className="font-semibold text-gray-900">{t.languages[lang]}</dt>
          <dd>{doctor.languages.map((code) => languageName(code, lang)).join(comma)}</dd>
        </div>
      )}
      {places.some((p) => p.name || p.where) && (
        <div>
          <dt className="font-semibold text-gray-900">{t.clinics[lang]}</dt>
          {places.map((p) => (
            <dd key={p.id} className="mt-1">
              {p.name && <span className="block font-medium">{p.name}</span>}
              {p.where && <span className="block text-gray-600">{p.where}</span>}
              {p.mapUrl && (
                <a href={p.mapUrl} target="_blank" rel="noopener noreferrer" className="text-teal-700 hover:underline">
                  {t.map[lang]}
                </a>
              )}
            </dd>
          ))}
        </div>
      )}
    </dl>
  );
}
