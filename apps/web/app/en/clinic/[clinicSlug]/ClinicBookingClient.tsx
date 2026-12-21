'use client';

import { useState, useEffect, useCallback } from 'react';

interface Doctor {
  id: string;
  name_en: string;
  name_ar: string;
  title_ar: string;
}

interface Slot {
  id: string;
  start_time: string;
  end_time: string;
  is_available: boolean;
}

interface ClinicBookingClientProps {
  tenantId: string;
  clinicName: string;
  doctors: Doctor[];
  bookingMode: string;
}

const FAILED = 'Something went wrong, please try again';

/** Slot times are floating clinic-local wall clocks (lib/slots.ts) — format in UTC. */
export default function ClinicBookingClient({
  tenantId,
  clinicName,
  doctors,
  bookingMode,
}: ClinicBookingClientProps) {
  const [selectedDoctor, setSelectedDoctor] = useState(doctors[0]?.id ?? '');
  const [slots, setSlots] = useState<Slot[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [bookingForm, setBookingForm] = useState(false);
  const [patientName, setPatientName] = useState('');
  const [patientPhone, setPatientPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');

  // Fetch available slots for selected doctor (next 7 days)
  const fetchSlots = useCallback(async () => {
    if (!selectedDoctor) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/clinics/${tenantId}/slots?doctor_id=${selectedDoctor}&days=7`);
      const data = await res.json().catch(() => ({}));
      setSlots(res.ok ? (data.slots ?? []) : []);
    } catch {
      // Silently fail
    } finally {
      setLoading(false);
    }
  }, [selectedDoctor, tenantId]);

  useEffect(() => {
    fetchSlots();
  }, [fetchSlots]);

  async function handleBookSlot() {
    if (!selectedSlot || !patientName || !patientPhone) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch(`/api/clinics/${tenantId}/book`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slot_id: selectedSlot,
          doctor_id: selectedDoctor,
          patient_name: patientName,
          patient_phone: patientPhone,
          locale: 'en',
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(data.error ?? FAILED);
        // The slot may have just been taken — refresh the list.
        if (res.status === 409) fetchSlots();
        return;
      }

      setSuccess(true);
      setBookingForm(false);
      setSelectedSlot(null);
      setPatientName('');
      setPatientPhone('');
    } catch {
      setError(FAILED);
    } finally {
      setSubmitting(false);
    }
  }

  // Group slots by date
  const slotsByDate = new Map<string, Slot[]>();
  for (const slot of slots) {
    const date = slot.start_time.split('T')[0] ?? '';
    if (!slotsByDate.has(date)) slotsByDate.set(date, []);
    slotsByDate.get(date)!.push(slot);
  }

  if (success) {
    return (
      <div className="bg-green-50 border border-green-200 rounded-xl p-6 text-center">
        <span className="text-4xl block mb-3">✅</span>
        <p className="text-lg font-semibold text-green-800">Appointment booked successfully!</p>
        <p className="text-sm text-green-600 mt-1">
          You will receive a WhatsApp confirmation shortly
        </p>
        <button
          onClick={() => setSuccess(false)}
          className="mt-4 text-sm text-teal-600 hover:underline"
        >
          Book another appointment
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold text-gray-900">
        {bookingMode === 'slots_only' ? 'Book appointment' : 'Book an appointment'}
      </h2>

      {/* Doctor selector */}
      {doctors.length > 1 && (
        <div className="flex gap-2 overflow-x-auto">
          {doctors.map((doc) => (
            <button
              key={doc.id}
              onClick={() => {
                setSelectedDoctor(doc.id);
                setSelectedSlot(null);
              }}
              className={`flex-shrink-0 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                selectedDoctor === doc.id
                  ? 'bg-teal-600 text-white'
                  : 'bg-white text-gray-700 border border-gray-200'
              }`}
            >
              Dr. {doc.name_en}
            </button>
          ))}
        </div>
      )}

      {/* Loading */}
      {loading && (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-20 bg-gray-100 rounded-xl animate-pulse" />
          ))}
        </div>
      )}

      {/* Slots by date */}
      {!loading && slotsByDate.size === 0 && (
        <div className="bg-white rounded-2xl shadow-card p-8 text-center">
          <p className="text-gray-400 text-sm">No slots available at the moment</p>
        </div>
      )}

      {!loading &&
        Array.from(slotsByDate.entries()).map(([date, dateSlots]) => {
          const dayName = new Date(date).toLocaleDateString('en-US', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            timeZone: 'UTC',
          });

          return (
            <div key={date} className="bg-white rounded-2xl shadow-card p-4">
              <p className="text-sm font-medium text-gray-700 mb-3">{dayName}</p>
              <div className="flex flex-wrap gap-2">
                {dateSlots.map((slot) => {
                  const time = new Date(slot.start_time).toLocaleTimeString('en-US', {
                    hour: '2-digit',
                    minute: '2-digit',
                    timeZone: 'UTC',
                  });
                  const isSelected = selectedSlot === slot.id;

                  return (
                    <button
                      key={slot.id}
                      disabled={!slot.is_available}
                      onClick={() => {
                        setSelectedSlot(isSelected ? null : slot.id);
                        if (!isSelected) setBookingForm(true);
                      }}
                      className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                        !slot.is_available
                          ? 'bg-gray-100 text-gray-400 cursor-not-allowed line-through'
                          : isSelected
                          ? 'bg-teal-600 text-white'
                          : 'bg-teal-50 text-teal-700 hover:bg-teal-100 border border-teal-200'
                      }`}
                    >
                      {time} {!slot.is_available ? '— Booked' : '✓'}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}

      {/* Booking Form (appears when slot selected) */}
      {bookingForm && selectedSlot && (
        <div className="bg-white rounded-2xl shadow-card p-5 border-2 border-teal-200 space-y-4">
          <h3 className="text-base font-semibold text-gray-900">Booking details</h3>

          <div>
            <label className="block text-sm text-gray-600 mb-1">Name</label>
            <input
              type="text"
              value={patientName}
              onChange={(e) => setPatientName(e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:border-transparent outline-none"
              placeholder="Your full name"
              required
            />
          </div>

          <div>
            <label className="block text-sm text-gray-600 mb-1">Mobile number</label>
            <input
              type="tel"
              value={patientPhone}
              onChange={(e) => setPatientPhone(e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:border-transparent outline-none"
              placeholder="01xxxxxxxxx"
              required
            />
          </div>

          {error && <p className="text-sm text-rose-600">{error}</p>}

          <div className="flex gap-3">
            <button
              onClick={handleBookSlot}
              disabled={submitting || !patientName || !patientPhone}
              className="flex-1 bg-teal-600 text-white py-2.5 rounded-lg text-sm font-medium hover:bg-teal-700 disabled:opacity-50 transition-colors"
            >
              {submitting ? 'Booking...' : 'Confirm booking'}
            </button>
            <button
              onClick={() => {
                setBookingForm(false);
                setSelectedSlot(null);
              }}
              className="px-4 py-2.5 text-sm text-gray-600 bg-gray-100 rounded-lg hover:bg-gray-200"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
