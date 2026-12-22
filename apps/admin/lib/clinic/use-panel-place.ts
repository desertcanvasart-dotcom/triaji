'use client';

import { useCallback, useEffect, useState } from 'react';

const key = (doctorId: string) => `dt.panelPlace.${doctorId}`;

/**
 * The clinic this desk works at, per doctor, remembered on this device: a
 * reception computer stays in one clinic. null until one is picked.
 */
export function usePanelPlace(doctorId: string): [string | null, (id: string) => void] {
  // Kept with its doctor, so switching doctor never uses the other's clinic.
  const [picked, setPicked] = useState<{ doctorId: string; id: string | null }>({ doctorId: '', id: null });

  useEffect(() => {
    let id: string | null = null;
    try {
      id = window.localStorage.getItem(key(doctorId));
    } catch {
      // private mode: the choice lasts for this page only
    }
    setPicked({ doctorId, id });
  }, [doctorId]);

  const choose = useCallback(
    (id: string) => {
      setPicked({ doctorId, id });
      try {
        window.localStorage.setItem(key(doctorId), id);
      } catch {
        // see above
      }
    },
    [doctorId]
  );

  return [picked.doctorId === doctorId ? picked.id : null, choose];
}
