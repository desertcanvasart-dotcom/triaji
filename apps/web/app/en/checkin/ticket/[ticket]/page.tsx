import { Suspense } from 'react';
import type { Metadata } from 'next';
import CheckInTicket from '@/components/checkin/CheckInTicket';

export const metadata: Metadata = {
  title: 'Queue ticket',
  robots: { index: false, follow: false },
};

export default async function CheckInTicketEN({ params }: { params: Promise<{ ticket: string }> }) {
  const { ticket } = await params;
  return (
    <Suspense>
      <CheckInTicket ticket={ticket} lang="en" />
    </Suspense>
  );
}
