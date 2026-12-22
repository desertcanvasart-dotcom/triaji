'use client';

import Link from 'next/link';
import { WeeklyBarChart } from '@/components/charts';
import { egp } from '@/components/billing/provider-ui';
import { ListState, Panel, SlaBadge, useInsurerData } from './insurer-ui';

interface Stats {
  pending_verifications: number;
  pending_preauths: number;
  active_claims: number;
  total_payable_egp: number;
  urgent_preauths: { id: string; patient_name: string; procedure: string; sla_deadline: string | null }[];
  weekly_claims: { date: string; submitted: number; approved: number; rejected: number }[];
}

const weekday = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('ar-EG', { weekday: 'long', timeZone: 'UTC' });

export default function InsuranceDashboard() {
  const { data, error, reload } = useInsurerData<Stats>('/stats', 60_000);
  const cards: [string, string | number, string, string][] = data
    ? [
        ['بوليصات مستنية مراجعة', data.pending_verifications, '🪪', '/insurance/verifications'],
        ['موافقات مسبقة مستنية رد', data.pending_preauths, '📋', '/insurance/pre-auth'],
        ['مطالبات مستنية قرار', data.active_claims, '📄', '/insurance/claims'],
        ['موافق عليه ولسه ما اتسددش', egp(data.total_payable_egp), '💰', '/insurance/remittance'],
      ]
    : [];
  return (
    <ListState loading={!data} error={error} onRetry={reload} empty={null}>
      {data && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {cards.map(([label, value, icon, href]) => (
              <Link key={href} href={href} className="rounded-2xl bg-white p-5 shadow-card hover:ring-2 hover:ring-teal-200">
                <p className="text-xs text-gray-500">
                  <span aria-hidden>{icon}</span> {label}
                </p>
                <p className="mt-1 text-xl font-bold text-teal-900">{value}</p>
              </Link>
            ))}
          </div>
          {data.urgent_preauths.length > 0 && (
            <Panel title="موافقات عاجلة">
              <ul className="divide-y divide-gray-100">
                {data.urgent_preauths.map((r) => (
                  <li key={r.id}>
                    <Link href={`/insurance/pre-auth/${r.id}`} className="flex items-center justify-between gap-3 py-3 hover:bg-gray-50">
                      <span className="min-w-0">
                        <b className="block text-sm text-gray-900">{r.patient_name}</b>
                        <span className="block truncate text-xs text-gray-500">{r.procedure}</span>
                      </span>
                      <SlaBadge deadline={r.sla_deadline} />
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          <Panel title="مطالبات آخر 7 أيام">
            <WeeklyBarChart
              allowDecimals={false}
              data={data.weekly_claims.map((d) => ({ name: weekday(d.date), جديدة: d.submitted, موافقة: d.approved, مرفوضة: d.rejected }))}
              bars={[
                { dataKey: 'جديدة', fill: '#2563eb', radius: [4, 4, 0, 0] },
                { dataKey: 'موافقة', fill: '#0d9488', radius: [4, 4, 0, 0] },
                { dataKey: 'مرفوضة', fill: '#e11d48', radius: [4, 4, 0, 0] },
              ]}
            />
          </Panel>
        </div>
      )}
    </ListState>
  );
}
