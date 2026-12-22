'use client';

import { useState } from 'react';
import Link from 'next/link';
import Modal from '@/components/ui/Modal';
import PageHeader from '@/components/ui/PageHeader';
import { showToast } from '@/components/ui/Toast';
import { ErrorNote, dangerButton, egp, inputClass, primaryButton } from '@/components/billing/provider-ui';
import { clinicToday } from '@/lib/clinic/today';
import { DecisionButtons, Facts, Field, ListState, Panel, StatusBadge, URGENCY, day, insurerRequest, useInsurerData } from './insurer-ui';

interface PreAuth {
  id: string;
  patient_name: string;
  policy_number: string | null;
  requesting_provider: string | null;
  doctor_name: string | null;
  procedure_type: string;
  procedure_description_ar: string;
  icd10_code: string | null;
  estimated_cost_egp: number | null;
  clinical_justification_ar: string;
  clinical_justification_en: string | null;
  urgency: string;
  status: string;
  submitted_at: string;
  reviewed_at: string | null;
  approved_amount_egp: number | null;
  approval_conditions_ar: string | null;
  denial_reason_ar: string | null;
  denial_code: string | null;
  preauth_reference: string | null;
  valid_from: string | null;
  valid_until: string | null;
}
type Pick = 'approved' | 'approved_partial' | 'refused';

export default function PreAuthDetail({ requestId }: { requestId: string }) {
  const { data, error, reload } = useInsurerData<{ request: PreAuth }>(`/preauth/${requestId}`);
  const [pick, setPick] = useState<Pick | null>(null);
  const r = data?.request;
  return (
    <div dir="rtl">
      <PageHeader
        icon="📋"
        title="طلب موافقة مسبقة"
        subtitle={r?.patient_name}
        action={
          <Link href="/insurance/pre-auth" className="rounded-xl bg-white px-4 py-2 text-sm font-bold text-teal-800">
            كل الطلبات
          </Link>
        }
      />
      <ListState loading={!r} error={error} onRetry={reload} empty={null}>
        {r && (
          <div className="space-y-5">
            <Panel title="الطلب">
              <Facts
                items={[
                  ['الحالة', <StatusBadge key="s" status={r.status} />],
                  ['رقم البوليصة', r.policy_number],
                  ['الأولوية', (URGENCY[r.urgency] ?? URGENCY.routine!)[0]],
                  ['مقدم الخدمة', r.requesting_provider],
                  ['الطبيب', r.doctor_name],
                  ['اتقدم يوم', day(r.submitted_at)],
                  ['الإجراء', r.procedure_description_ar],
                  ['رمز ICD-10', r.icd10_code],
                  ['التكلفة المتوقعة', r.estimated_cost_egp === null ? null : egp(r.estimated_cost_egp)],
                ]}
              />
            </Panel>
            <Panel title="المبرر الطبي">
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-gray-800">{r.clinical_justification_ar}</p>
              {r.clinical_justification_en && (
                <p dir="ltr" className="mt-3 whitespace-pre-wrap text-sm text-gray-500">
                  {r.clinical_justification_en}
                </p>
              )}
            </Panel>
            {r.reviewed_at && (
              <Panel title={`القرار، ${day(r.reviewed_at)}`}>
                {r.denial_reason_ar ? (
                  <Facts items={[['سبب الرفض', r.denial_reason_ar], ['كود الرفض', r.denial_code]]} />
                ) : (
                  <Facts
                    items={[
                      ['المبلغ الموافق عليه', r.approved_amount_egp === null ? null : egp(r.approved_amount_egp)],
                      ['رقم الموافقة', r.preauth_reference],
                      ['سارية', r.valid_until ? `من ${day(r.valid_from)} لحد ${day(r.valid_until)}` : `من ${day(r.valid_from)}`],
                      ['الشروط', r.approval_conditions_ar],
                    ]}
                  />
                )}
              </Panel>
            )}
            {['submitted', 'under_review'].includes(r.status) && <DecisionButtons onPick={setPick} />}
            {pick && (
              <Decide
                request={r}
                pick={pick}
                onClose={() => setPick(null)}
                onDone={() => {
                  setPick(null);
                  void reload();
                }}
              />
            )}
          </div>
        )}
      </ListState>
    </div>
  );
}

function Decide({ request, pick, onClose, onDone }: { request: PreAuth; pick: Pick; onClose: () => void; onDone: () => void }) {
  const refused = pick === 'refused';
  const partial = pick === 'approved_partial';
  const [amount, setAmount] = useState(partial || request.estimated_cost_egp === null ? '' : String(request.estimated_cost_egp));
  const [reference, setReference] = useState('');
  const [from, setFrom] = useState(clinicToday());
  const [until, setUntil] = useState('');
  const [note, setNote] = useState('');
  const [code, setCode] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const ready = refused ? note.trim() !== '' : from !== '' && (!partial || Number(amount) > 0);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await insurerRequest(
        `/preauth/${request.id}/decide`,
        'PUT',
        refused
          ? { decision: 'denied', denial_reason_ar: note, denial_code: code }
          : {
              decision: pick,
              approved_amount_egp: amount === '' ? null : Number(amount),
              preauth_reference: reference,
              valid_from: from,
              valid_until: until || null,
              approval_conditions_ar: note,
            },
      );
      showToast('القرار اتسجّل', 'success');
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حصل خطأ، حاول تاني.');
      setSaving(false);
    }
  }
  return (
    <Modal open onClose={onClose} title={refused ? 'رفض الطلب' : partial ? 'موافقة جزئية' : 'موافقة على الطلب'}>
      <form onSubmit={save} className="space-y-4" dir="rtl">
        {!refused && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={partial ? 'المبلغ الموافق عليه (ج.م)' : 'المبلغ الموافق عليه (اختياري)'}>
              <input type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className={inputClass} />
            </Field>
            <Field label="رقم الموافقة (اختياري)">
              <input maxLength={60} value={reference} onChange={(e) => setReference(e.target.value)} className={inputClass} />
            </Field>
            <Field label="سارية من">
              <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputClass} />
            </Field>
            <Field label="لحد (اختياري)">
              <input type="date" min={from} value={until} onChange={(e) => setUntil(e.target.value)} className={inputClass} />
            </Field>
          </div>
        )}
        <Field label={refused ? 'سبب الرفض' : 'الشروط (اختياري)'}>
          <textarea rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} className={inputClass} />
        </Field>
        {refused && (
          <Field label="كود الرفض (اختياري)">
            <input maxLength={40} value={code} onChange={(e) => setCode(e.target.value)} className={inputClass} />
          </Field>
        )}
        <ErrorNote error={error} />
        <button type="submit" disabled={saving || !ready} className={refused ? dangerButton : primaryButton}>
          {saving ? 'جاري الحفظ…' : refused ? 'تأكيد الرفض' : 'تأكيد الموافقة'}
        </button>
      </form>
    </Modal>
  );
}
