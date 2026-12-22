'use client';

/**
 * "I'm at" on this device (batch 4, stage D). The choice holds for today
 * only; on a new day the server picks the clinic holding that day's slots.
 * Screens read it with useWorkPlace() and send it as `location` (GET) or
 * `location_id` (POST) to /api/doctor/today.
 */
import { useEffect, useState } from 'react';

const KEY = 'dt.workPlace';
const EVENT = 'dt-workplace';

function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

export function storedWorkPlace(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const v = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as { id?: string; day?: string } | null;
    return v?.id && v.day === todayKey() ? v.id : null;
  } catch {
    return null;
  }
}

export function chooseWorkPlace(id: string): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ id, day: todayKey() }));
  } catch {
    // private mode: the choice lasts for this page only
  }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: id }));
}

/** The clinic chosen on this device today, or null (= the server decides). */
export function useWorkPlace(): string | null {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    setId(storedWorkPlace());
    const onChange = () => setId(storedWorkPlace());
    window.addEventListener(EVENT, onChange);
    window.addEventListener('storage', onChange);
    return () => {
      window.removeEventListener(EVENT, onChange);
      window.removeEventListener('storage', onChange);
    };
  }, []);
  return id;
}

/** `&location=…` for a GET, or '' when the server should decide. */
export function placeQuery(id: string | null): string {
  return id ? `&location=${encodeURIComponent(id)}` : '';
}
