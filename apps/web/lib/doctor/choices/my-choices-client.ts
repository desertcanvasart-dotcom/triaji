'use client';

import { useEffect, useSyncExternalStore } from 'react';
import type { Choice, ChoiceKind } from './kinds';

/**
 * The signed-in doctor's own choices, loaded once and shared by every field on
 * the page. Until migration 098 is applied `available` is false and the fields
 * simply offer the ready lists.
 */
interface Mine extends Choice {
  id: string;
  kind: string;
}
interface State {
  available: boolean;
  choices: Mine[];
}

const EMPTY: State = { available: false, choices: [] };
const MAX_AGE_MS = 60_000;

let state = EMPTY;
let loadedAt = 0;
let loading = false;
const listeners = new Set<() => void>();

function set(next: State) {
  state = next;
  listeners.forEach((l) => l());
}

async function load() {
  if (loading || Date.now() - loadedAt < MAX_AGE_MS) return;
  loading = true;
  try {
    const res = await fetch('/api/doctor/choices', { cache: 'no-store' });
    const body = await res.json().catch(() => ({}));
    // Signed out, or someone else signed in: never keep the previous list.
    set(res.ok && Array.isArray(body.choices) ? { available: body.available === true, choices: body.choices } : EMPTY);
  } catch {
    // Offline: keep what we have; the fields still accept typing.
  } finally {
    loadedAt = Date.now();
    loading = false;
  }
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export function useMyChoices(): State {
  useEffect(() => {
    void load();
  }, []);
  return useSyncExternalStore(subscribe, () => state, () => EMPTY);
}

/** Returns an error message, or null when saved. */
export async function saveChoice(kind: ChoiceKind, choice: { ar: string; en: string }, locale: 'ar' | 'en'): Promise<string | null> {
  const failed = locale === 'ar' ? 'محفظناش الاختيار، حاول تاني' : 'Could not save it, please try again';
  try {
    const res = await fetch('/api/doctor/choices', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, ...choice, locale }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.saved) return body.error || failed;
    const saved = body.choice as Mine;
    set({ ...state, choices: [saved, ...state.choices.filter((c) => c.id !== saved.id)] });
    return null;
  } catch {
    return failed;
  }
}

export async function removeChoice(id: string): Promise<void> {
  try {
    const res = await fetch(`/api/doctor/choices?id=${id}`, { method: 'DELETE' });
    if (res.ok) set({ ...state, choices: state.choices.filter((c) => c.id !== id) });
  } catch {
    // Still on the list; the doctor can try again.
  }
}
