'use client';

import { useEffect, useState } from 'react';
import type { Lang } from '@triaji/shared/i18n';
import ProfileSwitcher from '../paediatric/ProfileSwitcher';
import ChildMedicalRecordDashboard from '../paediatric/ChildMedicalRecordDashboard';
import MedicalRecordDashboard from './MedicalRecordDashboard';

function savedChildId(): string | null {
  const match = document.cookie.match(/(?:^|;\s*)active_child_id=([^;]+)/);
  return match?.[1] ?? null;
}

/**
 * The medical record page: a strip to switch between the guardian and their
 * children (and add a child), then the record of whoever is selected.
 */
export default function MedicalRecordWithProfiles({ lang }: { lang: Lang }) {
  const [childId, setChildId] = useState<string | null>(null);

  // The cookie is only readable in the browser; AddChildForm sets it before sending the parent here.
  useEffect(() => {
    setChildId(savedChildId());
  }, []);

  return (
    <>
      <div className="bg-white border-b border-gray-200" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
        <div className="max-w-2xl mx-auto px-4">
          <ProfileSwitcher lang={lang} onChange={setChildId} />
        </div>
      </div>
      {childId ? (
        <ChildMedicalRecordDashboard key={childId} childId={childId} lang={lang} />
      ) : (
        <MedicalRecordDashboard lang={lang} />
      )}
    </>
  );
}
