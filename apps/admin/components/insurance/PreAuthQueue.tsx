'use client';

import { useState } from 'react';
import Link from 'next/link';
import { egp } from '@/components/billing/provider-ui';
import { Badge, ListState, More, SlaBadge, StatusBadge, Table, Tabs, URGENCY, day, useInsurerData } from './insurer-ui';

interface PreAuthRow {
  id: string;
  patient_name: string;
  doctor_name: string | null;
  procedure_description_ar: string;
  estimated_cost_egp: number | null;
  urgency: string;
  status: string;
  submitted_at: string;
  sla_deadline: string | null;
}

const TABS: ['open' | 'approved' | 'denied' | 'all', string][] = [
  ['open', 'مستنية رد'],
  ['approved', 'موافق عليها'],
  ['denied', 'مرفوضة'],
  ['all', 'الكل'],
];

export default function PreAuthQueue() {
  const [tab, setTab] = useState(TABS[0]![0]);
  // The refresh also moves the time left forward.
  const { data, error, reload } = useInsurerData<{ requests: PreAuthRow[]; total: number }>(`/preauth?status=${tab}`, 30_000);
  return (
    <>
      <Tabs tabs={TABS} value={tab} onChange={setTab} />
      <ListState loading={!data} error={error} onRetry={reload} empty={data?.requests.length ? null : 'مفيش طلبات هنا.'}>
        <Table head={['المريض', 'الإجراء', 'الطبيب', 'التكلفة المتوقعة', 'اتقدم يوم', 'الأولوية', 'الوقت المتبقي', 'الحالة', '']}>
          {data?.requests.map((r) => {
            const [label, tone] = URGENCY[r.urgency] ?? URGENCY.routine!;
            return (
              <tr key={r.id}>
                <td className="font-medium text-gray-900">{r.patient_name}</td>
                <td className="min-w-[10rem] text-gray-600">{r.procedure_description_ar}</td>
                <td className="text-gray-600">{r.doctor_name ?? '—'}</td>
                <td className="whitespace-nowrap">{r.estimated_cost_egp === null ? '—' : egp(r.estimated_cost_egp)}</td>
                <td className="whitespace-nowrap text-gray-600">{day(r.submitted_at)}</td>
                <td>
                  <Badge tone={tone}>{label}</Badge>
                </td>
                <td>
                  <SlaBadge deadline={r.sla_deadline} />
                </td>
                <td>
                  <StatusBadge status={r.status} />
                </td>
                <td>
                  <Link href={`/insurance/pre-auth/${r.id}`} className="font-bold text-teal-700 hover:underline">
                    التفاصيل
                  </Link>
                </td>
              </tr>
            );
          })}
        </Table>
        <More shown={data?.requests.length ?? 0} total={data?.total ?? 0} />
      </ListState>
    </>
  );
}
