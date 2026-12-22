'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { showToast } from '@/components/ui/Toast';
import type { DayResponse } from '@/lib/clinic/day';
import type { PanelPlace } from '@/lib/clinic/places';

/**
 * "Now seeing" on the clinic dashboard: for each doctor, who is in the room,
 * who is next, and Call next / Done. Same data and actions as the Clinic day
 * page; a doctor with nobody in the room and nobody waiting is left out.
 * A doctor with several clinics gets one card per clinic.
 */

const REFRESH_MS = 15_000;

type Doctor = { id: string; name_ar: string };

export default function NowSeeing({ doctors }: { doctors: Doctor[] }) {
  const [days, setDays] = useState<Record<string, DayResponse>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const entries = await Promise.all(
      doctors.map(async (d) => {
        try {
          const res = await fetch(`/api/admin/day?doctor_id=${d.id}`, { cache: 'no-store' });
          return res.ok ? ([d.id, (await res.json()) as DayResponse] as const) : null;
        } catch {
          return null;
        }
      }),
    );
    setDays((prev) => {
      const next = { ...prev };
      for (const e of entries) if (e) next[e[0]] = e[1];
      return next;
    });
  }, [doctors]);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  async function act(key: string, url: string, method: 'POST' | 'PUT', body: unknown, done?: string) {
    setBusy(key);
    try {
      const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const j = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) showToast((j.message as string) || (j.error as string) || 'حدث خطأ', 'error');
      else if (done) showToast(done.replace('{n}', String((j.entry as { queue_number?: number } | undefined)?.queue_number ?? '')), 'success');
    } catch {
      showToast('تعذّر الاتصال', 'error');
    } finally {
      setBusy(null);
      await load();
    }
  }

  const cards = doctors
    .flatMap((doc) => {
      const day = days[doc.id];
      if (!day) return [];
      const places: (PanelPlace | null)[] = day.places.length > 1 ? day.places : [null];
      return places.map((place) => ({ doc, day, place }));
    })
    .map(({ doc, day, place }) => {
      const rows = place ? day.rows.filter((r) => r.location_id === place.id) : day.rows;
      const current = rows.find((r) => r.status === 'called') ?? null;
      const waiting = rows
        .filter((r) => r.status === 'waiting')
        .sort((a, b) => (a.queue_number ?? Infinity) - (b.queue_number ?? Infinity));
      if (!current && waiting.length === 0) return null;
      return { doc, day, place, current, waiting };
    })
    .filter((c): c is NonNullable<typeof c> => c !== null);

  if (cards.length === 0) return null;

  return (
    <div className="mb-6 space-y-3">
      {cards.map(({ doc, day, place, current, waiting }) => {
        const next = waiting[0] ?? null;
        return (
          <div
            key={`${doc.id}-${place?.id ?? ''}`}
            className={`rounded-2xl p-5 ${current ? 'border-2 border-amber-300 bg-amber-50' : 'border-2 border-dashed border-teal-200 bg-white/70'}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-amber-800">
                  عند الدكتور دلوقتي{doctors.length > 1 ? ` · ${doc.name_ar}` : ''}
                  {place ? ` · 📍 ${place.name_ar}` : ''}
                </p>
                {current ? (
                  <p className="mt-1 text-xl font-bold text-gray-900">
                    <span className="text-amber-700" dir="ltr">#{current.queue_number}</span> — {current.patient_name}
                  </p>
                ) : (
                  <p className="mt-1 text-sm text-gray-500">مفيش حد عند الدكتور</p>
                )}
                <p className="mt-2 text-sm text-gray-500">
                  {next ? (
                    <>
                      التالي: <span className="font-semibold text-gray-800" dir="ltr">#{next.queue_number}</span> {next.patient_name}
                      {waiting.length > 1 && <span> · {waiting.length} في الانتظار</span>}
                    </>
                  ) : (
                    'مفيش حد مستني'
                  )}
                </p>
              </div>
              {day.can.queue && (
                <div className="flex flex-wrap gap-2">
                  {current?.queue_entry_id && (
                    <button
                      type="button"
                      onClick={() => void act(current.key, `/api/admin/queue/${current.queue_entry_id}`, 'PUT', { status: 'completed' })}
                      disabled={busy !== null}
                      className="rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50"
                    >
                      ✓ خلص الكشف
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      void act(`call-${doc.id}-${place?.id ?? ''}`, '/api/admin/queue/call-next', 'POST', { doctor_id: doc.id, location_id: place?.id }, 'تم استدعاء المريض رقم {n}')
                    }
                    disabled={busy !== null || waiting.length === 0}
                    className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-600 disabled:opacity-50"
                  >
                    ⏭ نداء المريض التالي{waiting.length > 0 ? ` (${waiting.length})` : ''}
                  </button>
                </div>
              )}
            </div>
            <div className="mt-3 text-end">
              <Link href="/clinic/day" className="text-sm font-medium text-teal-700 hover:text-teal-800">
                يوم العيادة ←
              </Link>
            </div>
          </div>
        );
      })}
    </div>
  );
}
