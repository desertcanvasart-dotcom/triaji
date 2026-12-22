'use client';

import { useState, useEffect, useCallback } from 'react';
import PlaceChooser from '@/components/booking/PlaceChooser';
import type { PublicPlace } from '@/lib/booking/place';
import { slotLabelsEn } from '@/lib/slots';
import type { Lang } from '@triaji/shared/i18n';

const t = {
  title: { ar: 'اختر موعد', en: 'Choose a time' },
  close: { ar: 'إغلاق', en: 'Close' },
  loading: { ar: 'جاري تحميل المواعيد...', en: 'Loading times...' },
  loadError: { ar: 'فشل تحميل المواعيد', en: 'Could not load the times' },
  retry: { ar: 'حاول مرة أخرى', en: 'Try again' },
  none: { ar: 'لا توجد مواعيد متاحة حالياً لهذا الدكتور', en: 'This doctor has no available times right now' },
  confirm: { ar: 'تأكيد الحجز', en: 'Confirm time' },
} as const;

interface AvailableSlot {
  id: string;
  slotDatetime: string;
  durationMinutes: number;
  dayAr: string;
  dateAr: string;
  timeAr: string;
  /** The clinic this slot is at (migration 095). */
  locationId?: string | null;
  /** The visit price, when it can be paid online while booking. */
  payOnlineEgp?: number | null;
}

interface SlotsByDay {
  dayLabel: string;
  slots: AvailableSlot[];
}

interface SlotPickerProps {
  doctorId: string;
  doctorName: string;
  lang: Lang;
  onSelectSlot: (slot: AvailableSlot) => void;
  onClose: () => void;
}

export default function SlotPicker({ doctorId, doctorName, lang, onSelectSlot, onClose }: SlotPickerProps) {
  const [slots, setSlots] = useState<AvailableSlot[]>([]);
  const [places, setPlaces] = useState<PublicPlace[]>([]);
  const [placeId, setPlaceId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchSlots = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/doctors/${doctorId}/slots?days=14`);
      const data = (await res.json()) as { slots: AvailableSlot[]; places?: PublicPlace[]; error?: string };
      if (!res.ok) throw new Error(data.error ?? `slots ${res.status}`);
      setSlots(data.slots);
      const list = data.places ?? [];
      setPlaces(list);
      setPlaceId((cur) => (cur && list.some((p) => p.id === cur) ? cur : (list[0]?.id ?? null)));
    } catch (err) {
      console.error('Loading slots failed:', err);
      setError(t.loadError[lang]);
    } finally {
      setIsLoading(false);
    }
  }, [doctorId, lang]);

  useEffect(() => {
    fetchSlots();
  }, [fetchSlots]);

  // Group slots by day
  const slotsByDay: SlotsByDay[] = [];
  const dayMap = new Map<string, AvailableSlot[]>();

  // With several clinics, only the chosen clinic's times.
  const shown = places.length > 1 && placeId ? slots.filter((s) => s.locationId === placeId) : slots;
  for (const slot of shown) {
    const dayKey = slot.dateAr;
    const existing = dayMap.get(dayKey);
    if (existing) {
      existing.push(slot);
    } else {
      dayMap.set(dayKey, [slot]);
    }
  }

  for (const [dayLabel, daySlots] of dayMap) {
    slotsByDay.push({ dayLabel: lang === 'en' && daySlots[0] ? slotLabelsEn(daySlots[0].slotDatetime).day : `${daySlots[0]?.dayAr ?? ''} ${dayLabel}`, slots: daySlots });
  }

  const selectedSlot = slots.find((s) => s.id === selectedSlotId);

  return (
    <div className="fixed inset-0 bg-teal-950/50 z-50 flex items-end justify-center" onClick={onClose}>
      <div
        className="bg-white rounded-t-2xl w-full max-w-lg max-h-[80vh] overflow-hidden flex flex-col animate-slide-up"
        dir={lang === 'ar' ? 'rtl' : 'ltr'}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b">
          <button onClick={onClose} aria-label={t.close[lang]} className="text-gray-400 hover:text-gray-600 text-2xl leading-none">
            ✕
          </button>
          <div className="text-center flex-1">
            <h3 className="font-bold text-gray-900">{t.title[lang]}</h3>
            <p className="text-sm text-teal-600">{doctorName}</p>
          </div>
          <div className="w-8" />
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4">
          {isLoading && (
            <div className="text-center py-8">
              <span className="text-gray-400 animate-pulse">{t.loading[lang]}</span>
            </div>
          )}

          {error && (
            <div className="text-center py-8">
              <p className="text-rose-500 mb-3">{error}</p>
              <button onClick={fetchSlots} className="text-teal-600 font-semibold underline">
                {t.retry[lang]}
              </button>
            </div>
          )}

          {!isLoading && !error && places.length > 0 && (
            <div className="mb-4">
              <PlaceChooser
                places={places}
                selectedId={placeId}
                onSelect={(id) => {
                  setPlaceId(id);
                  setSelectedSlotId(null);
                }}
                lang={lang}
              />
            </div>
          )}

          {!isLoading && !error && slotsByDay.length === 0 && (
            <div className="text-center py-8">
              <p className="text-gray-500">{t.none[lang]}</p>
            </div>
          )}

          {!isLoading && !error && slotsByDay.length > 0 && (
            <div className="space-y-4">
              {slotsByDay.map((day) => (
                <div key={day.dayLabel}>
                  <h4 className="text-sm font-bold text-gray-700 mb-2">{day.dayLabel}</h4>
                  <div className="flex flex-wrap gap-2">
                    {day.slots.map((slot) => (
                      <button
                        key={slot.id}
                        onClick={() => setSelectedSlotId(slot.id)}
                        className={`px-4 py-2 rounded-full text-sm font-medium transition-colors ${
                          selectedSlotId === slot.id
                            ? 'bg-teal-600 text-white'
                            : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                        }`}
                      >
                        {lang === 'en' ? slotLabelsEn(slot.slotDatetime).time : slot.timeAr}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t">
          <button
            onClick={() => selectedSlot && onSelectSlot(selectedSlot)}
            disabled={!selectedSlot}
            className="w-full bg-teal-600 text-white py-3 rounded-xl font-semibold hover:bg-teal-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {t.confirm[lang]}
          </button>
        </div>
      </div>
    </div>
  );
}
