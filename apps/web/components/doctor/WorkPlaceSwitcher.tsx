'use client';

import { useEffect, useState } from 'react';
import { chooseWorkPlace, placeQuery, useWorkPlace } from '@/lib/doctor/work-place-client';

interface Place {
  id: string;
  name_ar: string;
  name_en: string | null;
  is_main: boolean;
}

/**
 * "I'm at: [clinic]" in the portal sidebar. Hidden for a doctor with one
 * clinic. Today board, queue and assistant screen follow the choice.
 */
export default function WorkPlaceSwitcher({ lang }: { lang: 'ar' | 'en' }) {
  const chosen = useWorkPlace();
  const [places, setPlaces] = useState<Place[]>([]);
  const [current, setCurrent] = useState<string | null>(null);
  const [todayId, setTodayId] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    fetch(`/api/doctor/work-place?x=1${placeQuery(chosen)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { several?: boolean; places?: Place[]; place_id?: string | null; today_place_id?: string | null } | null) => {
        if (!live || !d) return;
        setPlaces(d.several ? (d.places ?? []) : []);
        setCurrent(d.place_id ?? null);
        setTodayId(d.today_place_id ?? null);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [chosen]);

  if (places.length < 2) return null;
  const label = (p: Place) => (lang === 'en' ? p.name_en || p.name_ar : p.name_ar);

  return (
    <label className="mt-3 block text-xs text-white/85">
      <span className="mb-1 block font-medium">{lang === 'en' ? "📍 I'm at" : '📍 أنا في'}</span>
      <select
        value={current ?? ''}
        onChange={(e) => chooseWorkPlace(e.target.value)}
        className="w-full rounded-lg border border-white/30 bg-white/15 px-2 py-1.5 text-sm font-semibold text-white focus:outline-none focus:ring-2 focus:ring-white/60 [&>option]:text-gray-900"
      >
        {places.map((p) => (
          <option key={p.id} value={p.id}>
            {label(p)}
            {p.id === todayId ? (lang === 'en' ? ' · today' : ' · مواعيد النهارده') : ''}
          </option>
        ))}
      </select>
    </label>
  );
}
