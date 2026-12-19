'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import NewBookingModal from '@/components/bookings/NewBookingModal';

/**
 * "Book an appointment" for the clinic panel: lets reception put a patient who
 * phoned or is standing at the desk into a future slot, without leaving the
 * clinic screens. Refreshes the server-rendered list once the booking exists.
 */
export default function NewAppointmentButton() {
  const [open, setOpen] = useState(false);
  const router = useRouter();

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="px-4 py-2 rounded-lg bg-teal-600 text-white text-sm font-medium hover:bg-teal-700 transition-colors"
      >
        + حجز موعد
      </button>
      <NewBookingModal
        open={open}
        onClose={() => setOpen(false)}
        onCreated={() => router.refresh()}
        lang="ar"
      />
    </>
  );
}
