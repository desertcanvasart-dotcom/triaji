'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { CallbackRequest } from '@/lib/callback-requests';
import { showToast } from '@/components/ui/Toast';

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-EG', {
    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo',
  });

/** Patients who found no doctor in the hospital's chat and asked for a call. */
export default function CallbackRequestsPanel({ requests }: { requests: CallbackRequest[] | null }) {
  const router = useRouter();
  const [saving, setSaving] = useState<string | null>(null);

  if (!requests) {
    return <div className="card mb-6 text-rose-700">Patients’ call-back requests could not be loaded. Refresh the page.</div>;
  }
  if (requests.length === 0) return null;

  const setStatus = async (id: string, status: CallbackRequest['status']) => {
    setSaving(id);
    const res = await fetch(`/api/admin/callback-requests/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    }).catch(() => null);
    setSaving(null);
    if (!res?.ok) return showToast('The request was not updated. Try again.', 'error');
    router.refresh();
  };

  const waiting = requests.filter((r) => r.status === 'new');
  const handled = requests.filter((r) => r.status !== 'new');

  return (
    <section className="card mb-6">
      <h2 className="text-lg font-semibold text-gray-900">Patients to call ({waiting.length})</h2>
      <p className="text-sm text-gray-500 mt-1">
        They used your chat and you had no doctor to offer. Please phone them; nothing is dialled automatically.
      </p>
      <ul className="mt-4 divide-y divide-gray-100">
        {waiting.map((r) => (
          <li key={r.id} className="py-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="flex-1 min-w-[12rem]">
              <p className="font-medium text-gray-900">
                <bdi>{r.patient_name}</bdi>
                {r.urgency_level === 'urgent' && (
                  <span className="ml-2 px-2 py-0.5 rounded-full text-xs font-medium bg-rose-100 text-rose-800">Urgent</span>
                )}
              </p>
              <p className="text-sm text-gray-500">{r.specialty ?? 'No specialty'} · asked {when(r.created_at)}</p>
            </div>
            <a href={`tel:+2${r.phone}`} className="font-mono text-teal-700 hover:underline">{r.phone}</a>
            <button className="btn-primary" disabled={saving === r.id} onClick={() => setStatus(r.id, 'done')}>
              Called
            </button>
            <button
              className="text-sm text-gray-500 hover:text-gray-800 disabled:opacity-50"
              disabled={saving === r.id}
              onClick={() => setStatus(r.id, 'cancelled')}
            >
              Not needed
            </button>
          </li>
        ))}
      </ul>
      {handled.length > 0 && (
        <details className="mt-3">
          <summary className="text-sm text-gray-600 cursor-pointer">Handled ({handled.length} latest)</summary>
          <ul className="mt-2 space-y-1 text-sm text-gray-600">
            {handled.map((r) => (
              <li key={r.id}>
                <bdi>{r.patient_name}</bdi> · {r.phone} · {r.status === 'done' ? 'called' : 'not needed'}
                {r.handled_by_name && ` · ${r.handled_by_name}`}{r.handled_at && `, ${when(r.handled_at)}`}{' '}
                <button className="text-teal-700 hover:underline" disabled={saving === r.id} onClick={() => setStatus(r.id, 'new')}>
                  Put back
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
