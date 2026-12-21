import { Suspense } from 'react';
import type { Metadata } from 'next';
import PatientMessages from '@/components/messages/PatientMessages';

export const metadata: Metadata = {
  title: 'My messages',
  robots: { index: false, follow: false },
};

export default function PatientMessagesEN() {
  return (
    <Suspense>
      <PatientMessages lang="en" />
    </Suspense>
  );
}
