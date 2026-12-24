'use client';

import { useState } from 'react';
import ClinicClaims from '@/components/clinic/ClinicClaims';
import ClinicInsurers from '@/components/clinic/ClinicInsurers';

type Tab = 'claims' | 'insurers';

const TABS: { value: Tab; label: string }[] = [
  { value: 'claims', label: 'المطالبات' },
  { value: 'insurers', label: 'شركات التأمين' },
];

/** The clinic's insurance page: its claims, and the companies it deals with. */
export default function ClinicInsurance() {
  const [tab, setTab] = useState<Tab>('claims');
  return (
    <div dir="rtl">
      <div className="mb-5 flex gap-1 border-b border-gray-200">
        {TABS.map((t) => (
          <button
            key={t.value}
            type="button"
            aria-pressed={tab === t.value}
            onClick={() => setTab(t.value)}
            className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${
              tab === t.value ? 'border-teal-600 text-teal-800' : 'border-transparent text-gray-600 hover:text-gray-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'claims' ? <ClinicClaims /> : <ClinicInsurers />}
    </div>
  );
}
