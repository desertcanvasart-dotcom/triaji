'use client';

import { useState } from 'react';
import Link from 'next/link';
import { egp } from '@/components/billing/provider-ui';
import { CLAIM_TYPES, ListState, More, StatusBadge, Table, Tabs, day, useInsurerData } from './insurer-ui';

interface ClaimRow {
  id: string;
  claim_number: string;
  claim_type: string;
  claimed_amount_egp: number;
  status: string;
  submitted_at: string | null;
  patient_name: string;
  provider_name: string | null;
}

const TABS: ['open' | 'approved' | 'paid' | 'rejected' | 'all', string][] = [
  ['open', 'مستنية قرار'],
  ['approved', 'موافق عليها'],
  ['paid', 'اتسددت'],
  ['rejected', 'مرفوضة'],
  ['all', 'الكل'],
];

export default function ClaimsQueue() {
  const [tab, setTab] = useState(TABS[0]![0]);
  const { data, error, reload } = useInsurerData<{ claims: ClaimRow[]; total: number }>(`/claims?status=${tab}`, 30_000);
  return (
    <>
      <Tabs tabs={TABS} value={tab} onChange={setTab} />
      <ListState loading={!data} error={error} onRetry={reload} empty={data?.claims.length ? null : 'مفيش مطالبات هنا.'}>
        <Table head={['رقم المطالبة', 'المريض', 'مقدم الخدمة', 'النوع', 'اتقدمت يوم', 'المبلغ', 'الحالة', '']}>
          {data?.claims.map((c) => (
            <tr key={c.id}>
              <td className="whitespace-nowrap font-mono text-xs" dir="ltr">
                {c.claim_number}
              </td>
              <td className="font-medium text-gray-900">{c.patient_name}</td>
              <td className="text-gray-600">{c.provider_name ?? '—'}</td>
              <td className="text-gray-600">{CLAIM_TYPES[c.claim_type] ?? c.claim_type}</td>
              <td className="whitespace-nowrap text-gray-600">{day(c.submitted_at)}</td>
              <td className="whitespace-nowrap font-medium">{egp(c.claimed_amount_egp)}</td>
              <td>
                <StatusBadge status={c.status} />
              </td>
              <td>
                <Link href={`/insurance/claims/${c.id}`} className="font-bold text-teal-700 hover:underline">
                  التفاصيل
                </Link>
              </td>
            </tr>
          ))}
        </Table>
        <More shown={data?.claims.length ?? 0} total={data?.total ?? 0} />
      </ListState>
    </>
  );
}
