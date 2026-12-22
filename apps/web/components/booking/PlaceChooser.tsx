'use client';

import type { PublicPlace } from '@/lib/booking/place';

/**
 * Which of the doctor's clinics to book at (batch 4, stage C). The chips show
 * only when the doctor has open slots at more than one clinic; the chosen
 * clinic's address, map link and price always show.
 */

type Lang = 'ar' | 'en';

const T = {
  where: { ar: 'هتكشف فين؟', en: 'Where would you like to be seen?' },
  map: { ar: 'افتح على الخريطة', en: 'Open in maps' },
  fee: { ar: 'الكشف', en: 'Visit' },
  egp: { ar: 'ج.م', en: 'EGP' },
} as const;

export function placeLabel(p: PublicPlace, lang: Lang): string {
  return lang === 'en' ? p.name_en || p.name_ar : p.name_ar;
}

/** "Area, governorate" — the short line under a clinic name. */
export function placeWhere(p: PublicPlace, lang: Lang): string {
  const gov = lang === 'en' ? p.governorate_en || p.governorate_ar : p.governorate_ar;
  return [p.area_ar, gov].filter(Boolean).join(lang === 'en' ? ', ' : '، ');
}

export default function PlaceChooser({
  places,
  selectedId,
  onSelect,
  lang,
}: {
  places: PublicPlace[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  lang: Lang;
}) {
  const selected = places.find((p) => p.id === selectedId) ?? places[0] ?? null;
  if (!selected) return null;
  const address = lang === 'en' ? selected.address_en || selected.address_ar : selected.address_ar;
  const nf = (n: number) => n.toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-US');
  const map = selected.lat != null && selected.lng != null ? `https://www.google.com/maps?q=${selected.lat},${selected.lng}` : null;

  return (
    <div className="space-y-2">
      {places.length > 1 && (
        <div>
          <p className="mb-2 text-sm font-semibold text-gray-900">🏥 {T.where[lang]}</p>
          <div role="radiogroup" aria-label={T.where[lang]} className="flex flex-wrap gap-2">
            {places.map((p) => {
              const on = p.id === selected.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => onSelect(p.id)}
                  className={`rounded-xl border px-3 py-2 text-start text-sm transition-colors ${
                    on ? 'border-teal-600 bg-teal-600 text-white' : 'border-gray-200 bg-white text-gray-800 hover:border-teal-700'
                  }`}
                >
                  <span className="block font-semibold">{placeLabel(p, lang)}</span>
                  {(placeWhere(p, lang) || p.fee_egp != null) && (
                    <span className={`block text-xs ${on ? 'text-white/85' : 'text-gray-500'}`}>
                      {[placeWhere(p, lang), p.fee_egp != null ? `${nf(p.fee_egp)} ${T.egp[lang]}` : '']
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
      <div className="rounded-xl bg-gray-50 px-3 py-2 text-xs text-gray-600 space-y-0.5">
        {places.length > 1 ? null : <p className="font-semibold text-gray-800">{placeLabel(selected, lang)}</p>}
        {(address || placeWhere(selected, lang)) && (
          <p>{[address, placeWhere(selected, lang)].filter(Boolean).join(lang === 'en' ? ', ' : '، ')}</p>
        )}
        <p className="flex flex-wrap gap-x-3">
          {selected.fee_egp != null && (
            <span>
              {T.fee[lang]}: <b className="text-gray-800">{nf(selected.fee_egp)} {T.egp[lang]}</b>
            </span>
          )}
          {map && (
            <a href={map} target="_blank" rel="noopener noreferrer" className="font-medium text-teal-700 hover:underline">
              📍 {T.map[lang]}
            </a>
          )}
        </p>
      </div>
    </div>
  );
}
