'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';

export interface SearchEntry {
  href: string;
  role: string;
  icon: string;
  title: string;
  /** Extra words that should match (summary, step titles). */
  text: string;
}

/** Fold Arabic spelling variants so "الغاء" finds "إلغاء" and "عياده" finds "عيادة". */
function fold(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي');
}

export default function DocsSearch({ entries, suggestions }: { entries: SearchEntry[]; suggestions: string[] }) {
  const [q, setQ] = useState('');
  const folded = useMemo(() => entries.map((e) => ({ e, title: fold(e.title), all: fold(`${e.title} ${e.role} ${e.text}`) })), [entries]);

  const results = useMemo(() => {
    const words = fold(q).split(/\s+/).filter((w) => w.length > 1);
    if (words.length === 0) return [];
    return folded
      .filter((f) => words.every((w) => f.all.includes(w)))
      .sort((x, y) => Number(words.every((w) => y.title.includes(w))) - Number(words.every((w) => x.title.includes(w))))
      .slice(0, 8)
      .map((f) => f.e);
  }, [q, folded]);

  const searching = q.trim().length > 1;

  return (
    <div className="mx-auto w-full max-w-2xl text-start">
      <label htmlFor="docs-search" className="sr-only">ابحث في مركز المساعدة</label>
      <div className="relative">
        <span className="pointer-events-none absolute inset-y-0 start-4 flex items-center text-lg" aria-hidden="true">🔍</span>
        <input
          id="docs-search"
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="عايز تعمل إيه؟ مثلاً: أضيف مساعد، أحجز موعد، فاتورة…"
          autoComplete="off"
          className="w-full rounded-2xl border-0 bg-white py-4 pe-4 ps-12 text-base text-gray-900 shadow-xl shadow-black/10 outline-none ring-2 ring-transparent placeholder:text-gray-400 focus:ring-teal-300"
        />
      </div>

      {!searching && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-xs text-white/70">جرّب:</span>
          {suggestions.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setQ(s)}
              className="rounded-full bg-white/15 px-3 py-1 text-xs font-medium text-white transition-colors hover:bg-white/25"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {searching && (
        <div className="mt-3 overflow-hidden rounded-2xl bg-white shadow-xl shadow-black/10" role="region" aria-live="polite" aria-label="نتائج البحث">
          {results.length === 0 ? (
            <p className="p-4 text-sm text-gray-500">
              مفيش نتيجة بالكلمات دي. جرّب كلمة تانية، أو اختار دورك من الكروت تحت.
            </p>
          ) : (
            <ul className="divide-y divide-gray-100">
              {results.map((r) => (
                <li key={r.href}>
                  <Link href={r.href} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-teal-50">
                    <span className="text-xl" aria-hidden="true">{r.icon}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-gray-900">{r.title}</span>
                      <span className="block text-xs text-gray-500">دليل {r.role}</span>
                    </span>
                    <span className="text-teal-600" aria-hidden="true">←</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
