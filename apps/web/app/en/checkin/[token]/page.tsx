import { Suspense } from 'react';
import type { Metadata } from 'next';
import SelfCheckIn from '@/components/checkin/SelfCheckIn';

export const metadata: Metadata = {
  title: 'Self check-in',
  robots: { index: false, follow: false },
};

export default async function SelfCheckInEN({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <Suspense>
      <SelfCheckIn token={token} lang="en" />
    </Suspense>
  );
}
