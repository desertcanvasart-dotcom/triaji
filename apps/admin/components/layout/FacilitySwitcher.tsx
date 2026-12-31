'use client';

import { useEffect, useState } from 'react';
import { showToast } from '@/components/ui/Toast';

interface Facility {
  id: string;
  name_ar: string;
  name_en: string;
}

const T = {
  ar: { label: 'المنشأة', failed: 'مقدرناش نفتح المنشأة. حاول تاني.' },
  en: { label: 'Facility', failed: 'Could not open this facility. Please try again.' },
};

/**
 * For a doctor who runs more than one facility with one login: which one the
 * panel is showing. Nothing for everyone else.
 */
export default function FacilitySwitcher({ lang }: { lang: 'ar' | 'en' }) {
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [current, setCurrent] = useState('');
  const [busy, setBusy] = useState(false);
  const t = T[lang];

  useEffect(() => {
    fetch('/api/admin/facilities')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        setFacilities(d?.facilities ?? []);
        setCurrent(d?.current ?? '');
      })
      .catch(() => undefined);
  }, []);

  if (facilities.length < 2) return null;

  async function open(tenantId: string) {
    setBusy(true);
    try {
      const res = await fetch('/api/admin/facilities', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tenant_id: tenantId }),
      });
      if (!res.ok) throw new Error();
      // A full load, so nothing of the other facility stays on the screen.
      window.location.assign((await res.json()).home);
    } catch {
      showToast(t.failed, 'error');
      setBusy(false);
    }
  }

  return (
    <label className="mt-3 block">
      <span className="mb-1 block text-xs text-white/80">{t.label}</span>
      <select
        value={current}
        disabled={busy}
        onChange={(e) => void open(e.target.value)}
        className="w-full rounded-lg border-0 bg-white px-2 py-1.5 text-sm font-medium text-gray-900 disabled:opacity-60"
      >
        {facilities.map((f) => (
          <option key={f.id} value={f.id}>
            {lang === 'ar' ? f.name_ar || f.name_en : f.name_en || f.name_ar}
          </option>
        ))}
      </select>
    </label>
  );
}
