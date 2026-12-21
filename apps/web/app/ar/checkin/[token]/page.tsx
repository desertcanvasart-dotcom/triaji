import { Suspense } from 'react';
import type { Metadata } from 'next';
import SelfCheckIn from '@/components/checkin/SelfCheckIn';

export const metadata: Metadata = {
  title: 'تسجيل الحضور',
  robots: { index: false, follow: false },
};

export default async function SelfCheckInAR({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <Suspense>
      <SelfCheckIn token={token} lang="ar" />
    </Suspense>
  );
}
