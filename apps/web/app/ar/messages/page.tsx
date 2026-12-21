import { Suspense } from 'react';
import type { Metadata } from 'next';
import PatientMessages from '@/components/messages/PatientMessages';

export const metadata: Metadata = {
  title: 'رسائلي',
  robots: { index: false, follow: false },
};

export default function PatientMessagesAR() {
  return (
    <Suspense>
      <PatientMessages lang="ar" />
    </Suspense>
  );
}
