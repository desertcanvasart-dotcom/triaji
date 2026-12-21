'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { clinicNowFloating } from '@/lib/clinic/today';
import { CLINIC_CANCEL_REASONS } from '@triaji/shared/constants/cancellation';

interface AppointmentActionsProps {
  bookingId: string;
  status: string;
  appointmentDatetime: string;
  /** Called after a change instead of refreshing the route (for client-fetched lists). */
  onDone?: () => void;
}

/**
 * Cancel (with a reason) or mark a no-show from the clinic's appointments list.
 * A booking can be cancelled until its time, and marked no-show once it has passed.
 */
export default function AppointmentActions({ bookingId, status, appointmentDatetime, onDone }: AppointmentActionsProps) {
  const router = useRouter();
  const [mode, setMode] = useState<'idle' | 'cancel' | 'no_show'>('idle');
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Appointment times are a floating clinic wall clock, not browser-local.
  const isPast = new Date(appointmentDatetime).getTime() < clinicNowFloating().getTime();
  const canCancel = !isPast && (status === 'pending' || status === 'confirmed');
  const canNoShow = isPast && status === 'confirmed';
  if (!canCancel && !canNoShow) return null;

  const submit = async (newStatus: 'cancelled' | 'no_show') => {
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/admin/bookings/${bookingId}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newStatus === 'cancelled' ? { status: newStatus, reason, note } : { status: newStatus }),
      });
      if (!res.ok) {
        setError(newStatus === 'cancelled' ? 'تعذّر إلغاء الحجز، حاول تاني.' : 'تعذّر التسجيل، حاول تاني.');
        return;
      }
      setMode('idle');
      if (onDone) onDone();
      else router.refresh();
    } catch {
      setError('تعذّر الاتصال، حاول تاني.');
    } finally {
      setBusy(false);
    }
  };

  if (mode === 'cancel') {
    return (
      <div className="w-64 rounded-lg border border-rose-200 bg-rose-50 p-3 space-y-2">
        <label htmlFor={`reason-${bookingId}`} className="block text-xs font-semibold text-rose-900">
          سبب الإلغاء <span className="text-rose-500">*</span>
        </label>
        <select
          id={`reason-${bookingId}`}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="w-full rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm"
        >
          <option value="">اختار السبب…</option>
          {CLINIC_CANCEL_REASONS.map((r) => (
            <option key={r.code} value={r.code}>{r.ar}</option>
          ))}
        </select>
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="ملاحظة (اختياري)"
          maxLength={300}
          className="w-full rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm"
        />
        {error && <p className="text-xs text-rose-700">{error}</p>}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void submit('cancelled')}
            disabled={busy || !reason}
            className="rounded-md bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-50"
          >
            {busy ? 'جاري الإلغاء…' : 'تأكيد الإلغاء'}
          </button>
          <button
            type="button"
            onClick={() => setMode('idle')}
            disabled={busy}
            className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
          >
            رجوع
          </button>
        </div>
      </div>
    );
  }

  if (mode === 'no_show') {
    return (
      <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 space-y-2">
        <p className="text-xs text-gray-800">تسجّل إن المريض محضرش؟</p>
        {error && <p className="text-xs text-rose-700">{error}</p>}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void submit('no_show')}
            disabled={busy}
            className="rounded-md bg-gray-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-gray-900 disabled:opacity-50"
          >
            {busy ? 'جاري التسجيل…' : 'أيوه، لم يحضر'}
          </button>
          <button
            type="button"
            onClick={() => setMode('idle')}
            disabled={busy}
            className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
          >
            رجوع
          </button>
        </div>
      </div>
    );
  }

  return canCancel ? (
    <button
      type="button"
      onClick={() => { setReason(''); setNote(''); setError(''); setMode('cancel'); }}
      className="rounded-md border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
    >
      إلغاء
    </button>
  ) : (
    <button
      type="button"
      onClick={() => { setError(''); setMode('no_show'); }}
      className="rounded-md border border-gray-300 px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50"
    >
      لم يحضر
    </button>
  );
}
