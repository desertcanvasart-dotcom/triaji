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
        className="rounded-xl bg-white px-4 py-2 text-sm font-semibold text-teal-700 shadow-sm transition-colors hover:bg-teal-50"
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
