'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { Lang } from '@triaji/shared/i18n';

/**
 * Opens a patient's exam page. A booked patient has one already; a walk-in's
 * is made on the first click.
 */

const FAILED = { ar: 'تعذر فتح الكشف، حاول تاني', en: 'Could not open the exam, please try again' } as const;

/** The exam (booking) id of a queue entry, making the walk-in's exam if needed. */
export async function openExamFor(queueId: string, lang: Lang): Promise<{ bookingId: string } | { error: string }> {
  try {
    const res = await fetch('/api/doctor/today', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'open_exam', queue_id: queueId, locale: lang }),
    });
    const json = (await res.json().catch(() => ({}))) as { booking_id?: string; error?: string };
    if (res.ok && json.booking_id) return { bookingId: json.booking_id };
    return { error: json.error ?? FAILED[lang] };
  } catch {
    return { error: FAILED[lang] };
  }
}

export default function OpenExamButton({
  lang,
  bookingId,
  queueId,
  write,
  className,
  children,
}: {
  lang: Lang;
  bookingId: string | null;
  queueId: string | null;
  /** Land on the open prescription form instead of the top of the exam page. */
  write?: 'prescription';
  className: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const href = (id: string) => `/${lang}/doctor/consultation/${id}${write ? `?write=${write}` : ''}`;

  if (bookingId) {
    return (
      <Link href={href(bookingId)} className={className}>
        {children}
      </Link>
    );
  }
  if (!queueId) return null;

  async function open(id: string) {
    setBusy(true);
    setError('');
    const result = await openExamFor(id, lang);
    if ('bookingId' in result) {
      router.push(href(result.bookingId));
      return;
    }
    setError(result.error);
    setBusy(false);
  }

  return (
    <>
      <button type="button" onClick={() => void open(queueId)} disabled={busy} className={`${className} disabled:opacity-50`}>
        {children}
      </button>
      {error && (
        <span role="alert" className="self-center text-xs text-rose-700">
          {error}
        </span>
      )}
    </>
  );
}
