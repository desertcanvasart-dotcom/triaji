'use client';

import { useId, useState } from 'react';
import type { MatchedDoctor } from '@triaji/shared/types';
import type { Lang } from '@triaji/shared/i18n';
import DoctorDetails from './DoctorDetails';

const t = {
  urgent: { ar: 'عاجل', en: 'Urgent' },
  accepts: { ar: 'يقبل', en: 'Accepts' },
  distance: { ar: (km: number) => `على بُعد ${km} كم`, en: (km: number) => `${km} km away` },
  clinics: { ar: 'عيادات', en: 'clinics' },
  km: { ar: 'كم', en: 'km' },
  map: { ar: 'الخريطة', en: 'Map' },
  fee: { ar: (n: number) => `${n} جنيه`, en: (n: number) => `EGP ${n}` },
  visitFee: { ar: (n: number) => `${n} جنيه للكشف`, en: (n: number) => `EGP ${n} per visit` },
  onlineFee: { ar: (n: number) => `${n} جنيه أونلاين`, en: (n: number) => `EGP ${n} online` },
  inClinic: { ar: 'عيادة', en: 'At the clinic' },
  online: { ar: 'أونلاين', en: 'Online' },
  book: { ar: 'احجز موعد', en: 'Book appointment' },
  details: { ar: 'عرض التفاصيل', en: 'View details' },
  hideDetails: { ar: 'إخفاء التفاصيل', en: 'Hide details' },
} as const;

interface DoctorCardProps {
  doctor: MatchedDoctor;
  urgencyLevel?: 'routine' | 'urgent' | 'emergency';
  lang?: Lang;
  onBookDoctor?: (doctor: MatchedDoctor, appointmentType: 'in_person' | 'telehealth') => void;
}

function StarRating({ rating }: { rating: number }) {
  const fullStars = Math.floor(rating);
  const hasHalf = rating - fullStars >= 0.3;
  const emptyStars = 5 - fullStars - (hasHalf ? 1 : 0);

  return (
    <span className="text-amber-400 text-sm ltr-nums" dir="ltr">
      {'★'.repeat(fullStars)}
      {hasHalf && '★'}
      {'☆'.repeat(emptyStars)}
    </span>
  );
}

function InitialsAvatar({ name }: { name: string }) {
  const cleanName = name.replace(/^(د|Dr)\.?\s+/i, '');
  const parts = cleanName.split(' ');
  const initials = parts.length >= 2
    ? `${parts[0]?.[0] ?? ''}${parts[1]?.[0] ?? ''}`
    : cleanName.slice(0, 2);

  return (
    <div className="w-16 h-16 rounded-full bg-teal-600 flex items-center justify-center text-white text-lg font-bold flex-shrink-0">
      {initials}
    </div>
  );
}

export default function DoctorCard({ doctor, urgencyLevel, lang = 'ar', onBookDoctor }: DoctorCardProps) {
  // Names are English only where someone entered them; the rest stay Arabic.
  const pick = (ar: string | null | undefined, en: string | null | undefined) => (lang === 'en' && en) || ar || '';
  const name = pick(doctor.nameAr, doctor.nameEn);
  const title = doctor.titleAr === 'دكتور' ? pick(doctor.titleAr, doctor.titleEn || 'Doctor') : pick(doctor.titleAr, doctor.titleEn);
  const address = pick(doctor.clinicAddressAr, doctor.clinicAddressEn);
  const [selectedType, setSelectedType] = useState<'in_person' | 'telehealth'>('in_person');
  const [showDetails, setShowDetails] = useState(false);
  const detailsId = useId();

  return (
    <div className="bg-white rounded-2xl p-4 shadow-card hover:shadow-raised transition-shadow">
      {/* Header: Avatar + Name + Specialty */}
      <div className="flex items-start gap-3 mb-3">
        {doctor.photoUrl ? (
          <img
            src={doctor.photoUrl}
            alt={name}
            className="w-16 h-16 rounded-full object-cover flex-shrink-0"
          />
        ) : (
          <InitialsAvatar name={name} />
        )}

        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-base font-bold text-gray-900 truncate">
              {name}
            </h3>
            {urgencyLevel === 'urgent' && (
              <span className="bg-amber-100 text-amber-700 text-xs font-semibold px-2 py-0.5 rounded-full flex-shrink-0">
                {t.urgent[lang]}
              </span>
            )}
          </div>
          <p className="text-sm text-teal-700 font-medium">{title}</p>
          <p className="text-sm text-gray-500">{pick(doctor.specialtyNameAr, doctor.specialtyNameEn)}</p>
          {doctor.insuranceAccepted && doctor.insuranceProviderNameAr && (
            <p className="text-sm text-green-600 font-medium flex items-center gap-1">
              <span>&#10003;</span>
              <span>{t.accepts[lang]} {pick(doctor.insuranceProviderNameAr, doctor.insuranceProviderNameEn)}</span>
            </p>
          )}
        </div>
      </div>

      {/* Info Grid */}
      <div className="space-y-2 mb-4">
        <div className="flex items-center gap-1 text-sm text-gray-600">
          <span>📍</span>
          <span>{pick(doctor.governorateNameAr, doctor.governorateNameEn)}</span>
          {doctor.distanceKm > 0 && (
            <span className="text-gray-400 ltr-nums">
              {' '}— {t.distance[lang](doctor.distanceKm)}
            </span>
          )}
        </div>

        {address && (
          <p className="text-sm text-gray-500 truncate">{address}</p>
        )}

        {/* Several clinics: the first (nearest or main) leads above; list them all. */}
        {(doctor.places?.length ?? 0) > 1 && (
          <details className="text-sm text-gray-600">
            <summary className="cursor-pointer text-teal-700 font-medium">
              🏥 <span className="ltr-nums">{doctor.places!.length}</span> {t.clinics[lang]}
            </summary>
            <ul className="mt-1 space-y-1">
              {doctor.places!.map((p) => (
                <li key={p.id} className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-medium text-gray-800">{pick(p.nameAr, p.nameEn)}</span>
                  <span className="text-gray-500">
                    {[p.areaAr, pick(p.governorateNameAr, p.governorateNameEn)].filter(Boolean).join(lang === 'en' ? ', ' : '، ')}
                  </span>
                  {p.distanceKm !== null && (
                    <span className="text-gray-400 ltr-nums">{p.distanceKm} {t.km[lang]}</span>
                  )}
                  {p.feeEgp !== null && <span className="ltr-nums">{t.fee[lang](p.feeEgp)}</span>}
                  {p.mapUrl && (
                    <a href={p.mapUrl} target="_blank" rel="noopener noreferrer" className="text-teal-700 hover:underline">
                      {t.map[lang]}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </details>
        )}

        <div className="flex items-center justify-between">
          {doctor.consultationFeeEgp !== null && (
            <span className="text-sm font-semibold text-gray-700 ltr-nums">
              {selectedType === 'telehealth' && doctor.telehealthFeeEgp !== null
                ? t.onlineFee[lang](doctor.telehealthFeeEgp)
                : t.visitFee[lang](doctor.consultationFeeEgp)}
            </span>
          )}
          <div className="flex items-center gap-1">
            <StarRating rating={doctor.ratingAvg} />
            <span className="text-xs text-gray-400 ltr-nums">
              ({doctor.ratingCount})
            </span>
          </div>
        </div>
      </div>

      {/* Telehealth Type Selector */}
      {doctor.offersTelehealth && (
        <div className="flex gap-2 mb-3">
          <button
            onClick={() => setSelectedType('in_person')}
            className={`flex-1 py-2 rounded-lg text-sm font-semibold transition-colors ${
              selectedType === 'in_person'
                ? 'bg-teal-600 text-white'
                : 'border border-gray-300 text-gray-600 hover:bg-gray-50'
            }`}
          >
            {t.inClinic[lang]}
          </button>
          <button
            onClick={() => setSelectedType('telehealth')}
            className={`flex-1 py-2 rounded-lg text-sm font-semibold transition-colors ${
              selectedType === 'telehealth'
                ? 'bg-teal-600 text-white'
                : 'border border-gray-300 text-gray-600 hover:bg-gray-50'
            }`}
          >
            {t.online[lang]}
          </button>
        </div>
      )}

      {/* Actions */}
      <div className="flex gap-2">
        <button
          onClick={() => onBookDoctor?.(doctor, selectedType)}
          className="flex-1 bg-teal-600 text-white py-2.5 rounded-lg font-semibold text-sm hover:bg-teal-700 transition-colors"
        >
          {t.book[lang]}
        </button>
        <button
          onClick={() => setShowDetails(!showDetails)}
          aria-expanded={showDetails}
          aria-controls={detailsId}
          className="flex-1 border border-gray-300 text-gray-600 py-2.5 rounded-lg font-semibold text-sm hover:bg-gray-50 transition-colors"
        >
          {showDetails ? t.hideDetails[lang] : t.details[lang]}
        </button>
      </div>

      {showDetails && <DoctorDetails id={detailsId} doctor={doctor} lang={lang} />}
    </div>
  );
}
