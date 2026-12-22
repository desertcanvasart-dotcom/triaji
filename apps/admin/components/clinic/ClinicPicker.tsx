'use client';

import type { PanelPlace } from '@/lib/clinic/places';

/**
 * "Clinic: [A] [B]" for a doctor with several clinics; nothing for one clinic.
 * Each shows how many are waiting there, so a line elsewhere is not forgotten.
 */
export default function ClinicPicker({
  places,
  value,
  waiting,
  onChange,
}: {
  places: PanelPlace[];
  value: string | null;
  waiting: Record<string, number>;
  onChange: (id: string) => void;
}) {
  if (places.length < 2) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-white px-4 py-3 shadow-card" role="group" aria-label="العيادة">
      <span className="text-sm font-semibold text-gray-700">📍 العيادة:</span>
      {places.map((p) => {
        const on = p.id === value;
        const n = waiting[p.id] ?? 0;
        return (
          <button
            key={p.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(p.id)}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
              on ? 'bg-teal-600 text-white shadow-sm' : 'border border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
            }`}
          >
            {p.name_ar}
            {n > 0 && (
              <span className={`ms-2 rounded-full px-1.5 py-0.5 text-xs font-bold ${on ? 'bg-white/20' : 'bg-amber-100 text-amber-800'}`}>
                {n} في الانتظار
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
