'use client';

import { useState } from 'react';
import Link from 'next/link';
import Modal from '@/components/ui/Modal';
import PageHeader from '@/components/ui/PageHeader';
import { showToast } from '@/components/ui/Toast';
import { ErrorNote, dangerButton, egp, inputClass, primaryButton } from '@/components/billing/provider-ui';
import {
  CLAIM_TYPES,
  DecisionButtons,
  Facts,
  Field,
  ListState,
  Panel,
  StatusBadge,
  Table,
  day,
  insurerRequest,
  useInsurerData,
} from './insurer-ui';

interface Claim {
  id: string;
  claim_number: string;
  claim_type: string;
  status: string;
  submitted_at: string | null;
  reviewed_at: string | null;
  patient_name: string;
  provider_name: string | null;
  doctor_name: string | null;
  policy_number: string | null;
  remaining_limit_egp: number | null;
  coverage_end: string | null;
  preauth_reference: string | null;
  total_amount_egp: number;
  claimed_amount_egp: number;
  approved_amount_egp: number | null;
  patient_copay_egp: number | null;
  notes_ar: string | null;
  rejection_reason_ar: string | null;
  rejection_code: string | null;
  appeal_reason_ar: string | null;
  remittance_number: string | null;
  paid_at: string | null;
  line_items: { description: string; icd10: string | null; quantity: number; unit_price: number; claimed: number }[];
}
type Pick = 'approved' | 'approved_partial' | 'refused';

const OPEN = ['submitted', 'under_review', 'appealed'];

export default function ClaimDetail({ claimId }: { claimId: string }) {
  const { data, error, reload } = useInsurerData<{ claim: Claim }>(`/claims/${claimId}`);
  const [pick, setPick] = useState<Pick | null>(null);
  const c = data?.claim;
  return (
    <div dir="rtl">
      <PageHeader
        icon="📄"
        title="تفاصيل المطالبة"
        subtitle={c && <span dir="ltr">{c.claim_number}</span>}
        action={
          <Link href="/insurance/claims" className="rounded-xl bg-white px-4 py-2 text-sm font-bold text-teal-800">
            كل المطالبات
          </Link>
        }
      />
      <ListState loading={!c} error={error} onRetry={reload} empty={null}>
        {c && (
          <div className="space-y-5">
            {c.status === 'appealed' && (
              <div className="rounded-2xl border border-purple-200 bg-purple-50 p-5 text-sm text-purple-900">
                <p className="font-bold">مقدم الخدمة قدّم تظلّم على الرفض</p>
                <p className="mt-1">{c.appeal_reason_ar ?? '—'}</p>
              </div>
            )}
            <Panel title="المطالبة">
              <Facts
                items={[
                  ['الحالة', <StatusBadge key="s" status={c.status} />],
                  ['المريض', c.patient_name],
                  ['رقم البوليصة', c.policy_number],
                  ['مقدم الخدمة', c.provider_name],
                  ['الطبيب', c.doctor_name],
                  ['النوع', CLAIM_TYPES[c.claim_type] ?? c.claim_type],
                  ['اتقدمت يوم', day(c.submitted_at)],
                  ['التغطية لحد', day(c.coverage_end)],
                  ['رقم الموافقة المسبقة', c.preauth_reference],
                ]}
              />
            </Panel>
            <Panel title="المبالغ">
              <Facts
                items={[
                  ['إجمالي الفاتورة', egp(c.total_amount_egp)],
                  ['المطلوب من الشركة', egp(c.claimed_amount_egp)],
                  ['المتبقي من الحد السنوي', c.remaining_limit_egp === null ? 'مش محدد' : egp(c.remaining_limit_egp)],
                  ...(c.approved_amount_egp === null ? [] : ([['الموافق عليه', egp(c.approved_amount_egp)]] as [string, string][])),
                  ...(c.patient_copay_egp === null ? [] : ([['تحمّل المريض', egp(c.patient_copay_egp)]] as [string, string][])),
                  ...(c.remittance_number
                    ? ([['اتسددت', `${day(c.paid_at)} · ${c.remittance_number}`]] as [string, string][])
                    : []),
                ]}
              />
              {OPEN.includes(c.status) && c.remaining_limit_egp !== null && c.claimed_amount_egp > c.remaining_limit_egp && (
                <p className="mt-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">المبلغ المطلوب أكبر من المتبقي في الحد السنوي للمريض.</p>
              )}
            </Panel>
            {c.line_items.length > 0 && (
              <Table head={['البند', 'ICD-10', 'الكمية', 'سعر الوحدة', 'المطلوب']}>
                {c.line_items.map((item, i) => (
                  <tr key={i}>
                    <td className="font-medium text-gray-900">{item.description}</td>
                    <td className="font-mono text-xs">{item.icd10 ?? '—'}</td>
                    <td>{item.quantity}</td>
                    <td className="whitespace-nowrap">{egp(item.unit_price)}</td>
                    <td className="whitespace-nowrap">{egp(item.claimed)}</td>
                  </tr>
                ))}
              </Table>
            )}
            {c.reviewed_at && (c.rejection_reason_ar || c.notes_ar) && (
              <Panel title={`القرار، ${day(c.reviewed_at)}`}>
                <p className="text-sm text-gray-800">{c.rejection_reason_ar ?? c.notes_ar}</p>
                {c.rejection_code && <p className="mt-1 text-xs text-gray-500">كود: {c.rejection_code}</p>}
              </Panel>
            )}
            {OPEN.includes(c.status) && <DecisionButtons onPick={setPick} />}
            {pick && (
              <Decide
                claim={c}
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

function Decide({ claim, pick, onClose, onDone }: { claim: Claim; pick: Pick; onClose: () => void; onDone: () => void }) {
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [code, setCode] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const refused = pick === 'refused';
  const partial = pick === 'approved_partial';
  const ready = refused ? note.trim() !== '' : !partial || (Number(amount) > 0 && Number(amount) < claim.claimed_amount_egp);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await insurerRequest(`/claims/${claim.id}/decide`, 'PUT', {
        decision: refused ? 'rejected' : pick,
        ...(partial && { approved_amount_egp: Number(amount) }),
        ...(refused ? { rejection_reason_ar: note, rejection_code: code } : { notes_ar: note }),
      });
      showToast('القرار اتسجّل', 'success');
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حصل خطأ، حاول تاني.');
      setSaving(false);
    }
  }
  return (
    <Modal open onClose={onClose} title={refused ? 'رفض المطالبة' : partial ? 'موافقة جزئية' : 'موافقة على المطالبة'}>
      <form onSubmit={save} className="space-y-4" dir="rtl">
        <p className="rounded-lg bg-gray-50 px-4 py-3 text-sm">
          {claim.patient_name} · المطلوب <b>{egp(claim.claimed_amount_egp)}</b>
        </p>
        {partial && (
          <Field label="المبلغ الموافق عليه (ج.م)">
            <input type="number" min="0.01" step="0.01" max={claim.claimed_amount_egp} value={amount} onChange={(e) => setAmount(e.target.value)} className={inputClass} />
          </Field>
        )}
        <Field label={refused ? 'سبب الرفض' : 'ملاحظات (اختياري)'}>
          <textarea rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} className={inputClass} />
        </Field>
        {refused && (
          <Field label="كود الرفض (اختياري)">
            <input maxLength={40} value={code} onChange={(e) => setCode(e.target.value)} className={inputClass} />
          </Field>
        )}
        <ErrorNote error={error} />
        <button type="submit" disabled={saving || !ready} className={refused ? dangerButton : primaryButton}>
          {saving ? 'جاري الحفظ…' : refused ? 'تأكيد الرفض' : `تأكيد الموافقة على ${egp(partial ? Number(amount) || 0 : claim.claimed_amount_egp)}`}
        </button>
      </form>
    </Modal>
  );
}
