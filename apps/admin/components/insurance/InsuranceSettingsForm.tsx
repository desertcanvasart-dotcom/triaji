'use client';

import { useState } from 'react';
import { showToast } from '@/components/ui/Toast';
import { ErrorNote, inputClass, primaryButton } from '@/components/billing/provider-ui';
import { Field, ListState, Panel, insurerRequest, useInsurerData } from './insurer-ui';

interface Hours {
  routine: number;
  urgent: number;
}

/** Only what the panel really uses: how long a pre-approval request may wait. */
export default function InsuranceSettingsForm() {
  const { data, error, reload } = useInsurerData<{ settings: Hours }>('/settings');
  return (
    <ListState loading={!data} error={error} onRetry={reload} empty={null}>
      {data && <Form initial={data.settings} />}
    </ListState>
  );
}

function Form({ initial }: { initial: Hours }) {
  const [routine, setRoutine] = useState(String(initial.routine));
  const [urgent, setUrgent] = useState(String(initial.urgent));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await insurerRequest('/settings', 'PUT', { routine: Number(routine), urgent: Number(urgent) });
      showToast('الإعدادات اتحفظت', 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حصل خطأ، حاول تاني.');
    } finally {
      setSaving(false);
    }
  }
  return (
    <form onSubmit={save} className="max-w-2xl">
      <Panel title="مهلة الرد على الموافقات المسبقة">
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="الطلب العادي (ساعات)">
              <input type="number" min="1" max="720" value={routine} onChange={(e) => setRoutine(e.target.value)} className={inputClass} />
            </Field>
            <Field label="العاجل والطوارئ (ساعات)">
              <input type="number" min="1" max="720" value={urgent} onChange={(e) => setUrgent(e.target.value)} className={inputClass} />
            </Field>
          </div>
          <p className="text-sm text-gray-500">الوقت المتبقي قدام كل طلب بيتحسب من المهلة دي، وبعدها الطلب يبقى «متأخر».</p>
          <ErrorNote error={error} />
          <button type="submit" disabled={saving} className={primaryButton}>
            {saving ? 'جاري الحفظ…' : 'حفظ الإعدادات'}
          </button>
        </div>
      </Panel>
    </form>
  );
}
