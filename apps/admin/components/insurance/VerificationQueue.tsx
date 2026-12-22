'use client';

import { useState } from 'react';
import Modal from '@/components/ui/Modal';
import { showToast } from '@/components/ui/Toast';
import { ErrorNote, inputClass, primaryButton } from '@/components/billing/provider-ui';
import { Field, ListState, More, Table, day, insurerRequest, useInsurerData } from './insurer-ui';

interface PolicyRow {
  id: string;
  patient_name: string;
  member_name: string | null;
  employer: string | null;
  policy_number: string;
  card_number: string | null;
  card_image_url: string | null;
  submitted_at: string;
}

export default function VerificationQueue() {
  const { data, error, reload } = useInsurerData<{ policies: PolicyRow[]; total: number }>('/verifications', 30_000);
  const [editing, setEditing] = useState<PolicyRow | null>(null);
  return (
    <>
      <ListState loading={!data} error={error} onRetry={reload} empty={data?.policies.length ? null : 'مفيش بوليصات مستنية مراجعة.'}>
        <Table head={['المريض', 'الاسم على الكارت', 'جهة العمل', 'رقم البوليصة', 'رقم الكارت', 'اتقدمت يوم', 'صورة الكارت', '']}>
          {data?.policies.map((p) => (
            <tr key={p.id}>
              <td className="font-medium text-gray-900">{p.patient_name}</td>
              <td className="text-gray-600">{p.member_name ?? '—'}</td>
              <td className="text-gray-600">{p.employer ?? '—'}</td>
              <td className="font-mono text-xs">{p.policy_number}</td>
              <td className="font-mono text-xs">{p.card_number ?? '—'}</td>
              <td className="whitespace-nowrap text-gray-600">{day(p.submitted_at)}</td>
              <td>
                {p.card_image_url ? (
                  <a href={p.card_image_url} target="_blank" rel="noopener noreferrer nofollow" className="text-teal-700 underline">
                    عرض الصورة
                  </a>
                ) : (
                  <span className="text-gray-400">مفيش</span>
                )}
              </td>
              <td>
                <button type="button" onClick={() => setEditing(p)} className="font-bold text-teal-700 hover:underline">
                  مراجعة
                </button>
              </td>
            </tr>
          ))}
        </Table>
        <More shown={data?.policies.length ?? 0} total={data?.total ?? 0} />
      </ListState>
      {editing && (
        <Review
          policy={editing}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            void reload();
          }}
        />
      )}
    </>
  );
}

function Review({ policy, onClose, onDone }: { policy: PolicyRow; onClose: () => void; onDone: () => void }) {
  const [status, setStatus] = useState('active');
  const [limit, setLimit] = useState('');
  const [copay, setCopay] = useState('');
  const [end, setEnd] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await insurerRequest(`/verifications/${policy.id}`, 'PUT', {
        status,
        annual_limit_egp: limit === '' ? null : Number(limit),
        copay_pct: copay === '' ? null : Number(copay),
        coverage_end: end || null,
      });
      showToast('المراجعة اتسجّلت', 'success');
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حصل خطأ، حاول تاني.');
      setSaving(false);
    }
  }
  return (
    <Modal open onClose={onClose} title={`مراجعة بوليصة ${policy.patient_name}`}>
      <form onSubmit={save} className="space-y-4" dir="rtl">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="الحالة">
            <select value={status} onChange={(e) => setStatus(e.target.value)} className={inputClass}>
              <option value="active">سارية</option>
              <option value="expired">منتهية</option>
              <option value="suspended">موقوفة</option>
            </select>
          </Field>
          <Field label="التغطية لحد (اختياري)">
            <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} className={inputClass} />
          </Field>
          <Field label="الحد السنوي بالجنيه (اختياري)">
            <input type="number" min="1" step="0.01" value={limit} onChange={(e) => setLimit(e.target.value)} className={inputClass} />
          </Field>
          <Field label="نسبة تحمّل المريض % (لو فاضية: 20)">
            <input type="number" min="0" max="100" step="0.01" value={copay} onChange={(e) => setCopay(e.target.value)} className={inputClass} />
          </Field>
        </div>
        <ErrorNote error={error} />
        <button type="submit" disabled={saving} className={primaryButton}>
          {saving ? 'جاري الحفظ…' : 'حفظ المراجعة'}
        </button>
      </form>
    </Modal>
  );
}
