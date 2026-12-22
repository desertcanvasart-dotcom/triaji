'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import type { QueueEntry } from '@triaji/shared/types';
import type { PanelPlace } from './places';

/** The row as the API returns it, with the doctor's clinic (migration 097). */
export type PanelQueueEntry = QueueEntry & { location_id?: string | null };

interface UseQueueRealtimeReturn {
  entries: PanelQueueEntry[];
  /** The doctor's clinics here, main first; empty when there is only one. */
  places: PanelPlace[];
  loading: boolean;
  error: string | null;
  /** Re-fetch now (call after an action that changes the queue). */
  refresh: () => Promise<void>;
}

/** How often the queue is re-fetched while the page is visible. */
const POLL_MS = 5000;

/**
 * React hook that keeps today's queue for a doctor in sync.
 *
 * Reads through GET /api/admin/queue rather than querying `clinic_queue` from
 * the browser: the table is service-role only under RLS (migration 033), so a
 * signed-in clinic user's direct query — and a Realtime subscription — returns
 * nothing. The route authenticates the user and scopes to their tenant, and it
 * picks the same "today" the POST route files new entries under.
 */
export function useQueueRealtime(
  tenantId: string,
  doctorId: string
): UseQueueRealtimeReturn {
  const [entries, setEntries] = useState<PanelQueueEntry[]>([]);
  const [places, setPlaces] = useState<PanelPlace[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Ignore a response that arrives after the doctor tab changed
  const requestRef = useRef(0);

  const fetchQueue = useCallback(async () => {
    if (!doctorId) {
      setEntries([]);
      setLoading(false);
      return;
    }
    const requestId = ++requestRef.current;
    try {
      const res = await fetch(
        `/api/admin/queue?doctor_id=${encodeURIComponent(doctorId)}`,
        { cache: 'no-store' }
      );
      const data = await res.json().catch(() => ({}));
      if (requestId !== requestRef.current) return;

      if (!res.ok) {
        setError(data.error || 'Failed to fetch queue');
        return;
      }

      setEntries((data.entries as PanelQueueEntry[]) ?? []);
      setPlaces((data.places as PanelPlace[]) ?? []);
      setError(null);
    } catch (err) {
      if (requestId !== requestRef.current) return;
      setError(err instanceof Error ? err.message : 'Failed to fetch queue');
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
    // tenantId is part of the key so a tenant switch re-fetches
  }, [tenantId, doctorId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setLoading(true);
    setEntries([]);
    setPlaces([]);
    fetchQueue();

    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') fetchQueue();
    }, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') fetchQueue();
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [fetchQueue]);

  return { entries, places, loading, error, refresh: fetchQueue };
}
