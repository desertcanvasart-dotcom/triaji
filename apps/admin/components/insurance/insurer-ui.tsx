'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { providerRequest } from '@/components/billing/provider-ui';

/** Pieces shared by the insurer panel's screens. */

export const insurerRequest = <T,>(path: string, method = 'GET', body?: unknown) =>
  providerRequest<T>(`/insurance${path}`, method, body);

/**
 * Loads one address, and again every `refreshMs`. A quiet refresh keeps what is
 * on screen, and an answer that arrives after the address changed is dropped.
 */
export function useInsurerData<T>(path: string, refreshMs = 0) {
  const [state, setState] = useState<{ path: string; data: T | null; error: string }>({ path, data: null, error: '' });
  const latest = useRef(0);
  const reload = useCallback(async () => {
    const turn = ++latest.current;
    try {
      const data = await insurerRequest<T>(path);
      if (turn === latest.current) setState({ path, data, error: '' });
    } catch (err) {
      const error = err instanceof Error ? err.message : 'حصل خطأ، حاول تاني.';
      if (turn === latest.current) setState((s) => ({ path, data: s.path === path ? s.data : null, error }));
    }
  }, [path]);
  useEffect(() => {
    void reload();
    if (!refreshMs) return;
    const timer = setInterval(() => void reload(), refreshMs);
    return () => clearInterval(timer);
  }, [reload, refreshMs]);
  const current = state.path === path;
  return { data: current ? state.data : null, error: current ? state.error : '', reload };
}

export const day = (at: string | null) =>
  at
    ? new Date(at).toLocaleDateString('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', year: 'numeric', month: 'short', day: 'numeric' })
    : '—';

const TONES = {
  blue: 'bg-blue-100 text-blue-800',
  yellow: 'bg-yellow-100 text-yellow-800',
  green: 'bg-green-100 text-green-800',
  teal: 'bg-teal-100 text-teal-800',
  rose: 'bg-rose-100 text-rose-800',
  purple: 'bg-purple-100 text-purple-800',
  gray: 'bg-gray-100 text-gray-700',
} as const;
type Tone = keyof typeof TONES;

const STATUS: Record<string, [string, Tone]> = {
  submitted: ['جديدة', 'blue'],
  under_review: ['قيد المراجعة', 'yellow'],
  approved: ['موافقة', 'green'],
  approved_partial: ['موافقة جزئية', 'teal'],
  paid: ['اتسددت', 'gray'],
  rejected: ['مرفوضة', 'rose'],
  denied: ['مرفوضة', 'rose'],
  appealed: ['تظلّم', 'purple'],
  issued: ['صادرة', 'blue'],
  closed: ['مقفولة', 'gray'],
  expired: ['منتهية', 'gray'],
  cancelled: ['ملغية', 'gray'],
};

export function Badge({ children, tone }: { children: React.ReactNode; tone: Tone }) {
  return <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${TONES[tone]}`}>{children}</span>;
}
export function StatusBadge({ status }: { status: string }) {
  const [label, tone] = STATUS[status] ?? [status, 'gray'];
  return <Badge tone={tone}>{label}</Badge>;
}

export const URGENCY: Record<string, [string, Tone]> = {
  routine: ['عادي', 'gray'],
  urgent: ['عاجل', 'yellow'],
  emergency: ['طوارئ', 'rose'],
};

export function SlaBadge({ deadline }: { deadline: string | null }) {
  if (!deadline) return <span className="text-xs text-gray-400">—</span>;
  const minutes = Math.floor((new Date(deadline).getTime() - Date.now()) / 60_000);
  if (minutes <= 0) return <Badge tone="rose">متأخر</Badge>;
  const label = minutes < 60 ? `${minutes} دقيقة` : minutes < 360 ? `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')} ساعة` : `${Math.floor(minutes / 60)} ساعة`;
  return <Badge tone={minutes < 120 ? 'rose' : minutes < 360 ? 'yellow' : 'green'}>{label}</Badge>;
}

export const CLAIM_TYPES: Record<string, string> = {
  consultation: 'كشف',
  lab_test: 'تحاليل',
  imaging: 'أشعة',
  medication: 'أدوية',
  procedure: 'إجراء',
  hospitalization: 'إقامة',
};

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: [T, string][]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="mb-4 flex flex-wrap gap-2">
      {tabs.map(([v, label]) => (
        <button
          key={v}
          type="button"
          aria-pressed={v === value}
          onClick={() => onChange(v)}
          className={`rounded-lg px-4 py-2 text-sm font-medium ${v === value ? 'bg-teal-700 text-white' : 'bg-white text-gray-700 shadow-card hover:bg-gray-50'}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** Error, loading and empty states of a list; `children` once there are rows. */
export function ListState({
  loading,
  error,
  empty,
  onRetry,
  children,
}: {
  loading: boolean;
  error: string;
  empty: string | null;
  onRetry: () => void;
  children: React.ReactNode;
}) {
  return (
    <>
      {error && (
        <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
          <button type="button" onClick={onRetry} className="font-bold underline">
            حاول تاني
          </button>
        </div>
      )}
      {loading ? (
        !error && <div className="h-48 animate-pulse rounded-2xl bg-white shadow-card" />
      ) : empty ? (
        <div className="rounded-2xl bg-white px-4 py-14 text-center text-sm text-gray-500 shadow-card">{empty}</div>
      ) : (
        children
      )}
    </>
  );
}

export function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-2xl bg-white shadow-card">
      <table className="w-full text-sm">
        <thead className="bg-gray-50 text-gray-600">
          <tr>
            {head.map((h) => (
              <th key={h} className="whitespace-nowrap px-4 py-3 text-right font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100 [&_td]:px-4 [&_td]:py-3">{children}</tbody>
      </table>
    </div>
  );
}

export const More = ({ shown, total }: { shown: number; total: number }) =>
  total > shown ? <p className="mt-3 text-center text-xs text-gray-500">ظاهر أول {shown} من {total}.</p> : null;

export function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl bg-white p-5 shadow-card">
      <h2 className="mb-4 text-base font-bold text-gray-900">{title}</h2>
      {children}
    </section>
  );
}
export function Facts({ items }: { items: [string, React.ReactNode][] }) {
  return (
    <dl className="grid grid-cols-2 gap-4 md:grid-cols-3">
      {items.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-xs text-gray-500">{label}</dt>
          <dd className="mt-0.5 break-words font-medium text-gray-900">{value ?? '—'}</dd>
        </div>
      ))}
    </dl>
  );
}
export function Field({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <label className={`block ${wide ? 'sm:col-span-2' : ''}`}>
      <span className="mb-1 block text-xs font-medium text-gray-600">{label}</span>
      {children}
    </label>
  );
}

/** Approve, approve part of it, or refuse. */
export function DecisionButtons({ onPick }: { onPick: (d: 'approved' | 'approved_partial' | 'refused') => void }) {
  const cls = 'rounded-lg px-5 py-2.5 text-sm font-bold text-white';
  return (
    <div className="flex flex-wrap gap-3">
      <button type="button" className={`${cls} bg-teal-600 hover:bg-teal-700`} onClick={() => onPick('approved')}>
        موافقة
      </button>
      <button type="button" className={`${cls} bg-amber-600 hover:bg-amber-700`} onClick={() => onPick('approved_partial')}>
        موافقة جزئية
      </button>
      <button type="button" className={`${cls} bg-rose-600 hover:bg-rose-700`} onClick={() => onPick('refused')}>
        رفض
      </button>
    </div>
  );
}
