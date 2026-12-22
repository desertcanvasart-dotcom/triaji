import Link from 'next/link';
import EmptyState from '@/components/ui/EmptyState';
import PageHeader from '@/components/ui/PageHeader';

export interface StatCard {
  label: string;
  value: string | number;
  icon: string;
  tone: keyof typeof TONES;
  href?: string;
}

export interface RecentBooking {
  id: string;
  patient: string;
  doctor: string;
  /** Cairo wall clock, stored without an offset. */
  at: string | null;
  status: string;
}

/** Icon tile and number colours, as on the clinic dashboard's cards. */
const TONES = {
  teal: { tile: 'bg-teal-50', value: 'text-teal-700' },
  green: { tile: 'bg-green-50', value: 'text-green-700' },
  amber: { tile: 'bg-amber-50', value: 'text-amber-700' },
  coral: { tile: 'bg-coral-50', value: 'text-coral-700' },
} as const;

const STATUS: Record<string, { label: string; className: string }> = {
  pending: { label: 'Pending', className: 'badge-amber' },
  awaiting_payment: { label: 'Awaiting payment', className: 'badge-amber' },
  confirmed: { label: 'Confirmed', className: 'badge-green' },
  cancelled: { label: 'Cancelled', className: 'badge-red' },
  completed: { label: 'Completed', className: 'badge-teal' },
  no_show: { label: 'No show', className: 'badge-gray' },
};

export default function DashboardView({
  stats,
  platformStats,
  bookings,
}: {
  stats: StatCard[];
  /** Empty for everyone but platform admins. */
  platformStats: StatCard[];
  bookings: RecentBooking[];
}) {
  return (
    <div>
      <PageHeader
        icon="🏥"
        title="Dashboard"
        action={
          <>
            <Link href="/bookings" className="btn-on-brand-soft">View Bookings</Link>
            <Link href="/doctors/new" className="btn-on-brand">+ Add Doctor</Link>
          </>
        }
      />

      <StatGrid stats={stats} />

      {platformStats.length > 0 && (
        <>
          <h2 className="mb-3 text-lg font-semibold text-ink">Platform Overview</h2>
          <StatGrid stats={platformStats} />
        </>
      )}

      <section className="overflow-hidden rounded-2xl bg-white shadow-card">
        <div className="flex items-center justify-between gap-3 px-5 py-4">
          <h2 className="text-lg font-semibold text-ink">Recent Bookings</h2>
          <Link href="/bookings" className="text-sm font-medium text-teal-700 hover:underline">View all</Link>
        </div>
        {bookings.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-y border-gray-100">
                  {['Patient', 'Doctor', 'Date', 'Status'].map((h) => (
                    <th key={h} className="table-header px-5 py-3">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {bookings.map((b) => {
                  const status = STATUS[b.status] ?? { label: b.status, className: 'badge-gray' };
                  return (
                    <tr key={b.id} className="transition-colors hover:bg-teal-50/40">
                      <td className="px-5 py-3.5 text-sm font-medium text-ink"><bdi>{b.patient}</bdi></td>
                      <td className="px-5 py-3.5 text-sm text-gray-700"><bdi>{b.doctor}</bdi></td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-sm text-gray-700">
                        {b.at
                          ? new Date(b.at).toLocaleDateString('en-US', {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : '—'}
                      </td>
                      <td className="px-5 py-3.5">
                        <span className={`badge whitespace-nowrap ${status.className}`}>{status.label}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="border-t border-gray-100">
            <EmptyState icon="📅" title="No bookings yet" description="New bookings will appear here." />
          </div>
        )}
      </section>
    </div>
  );
}

function StatGrid({ stats }: { stats: StatCard[] }) {
  return (
    <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {stats.map((stat) => {
        const tone = TONES[stat.tone];
        const card = (
          <>
            <span aria-hidden className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-xl ${tone.tile}`}>
              {stat.icon}
            </span>
            <span className="min-w-0">
              <span className="block text-sm text-gray-500">{stat.label}</span>
              <span className={`mt-0.5 block text-2xl font-bold ${tone.value}`}>{stat.value}</span>
            </span>
          </>
        );
        const className = 'flex items-start gap-3 rounded-2xl bg-white p-5 shadow-card';
        return stat.href ? (
          <Link key={stat.label} href={stat.href} className={`${className} transition-shadow hover:shadow-raised`}>
            {card}
          </Link>
        ) : (
          <div key={stat.label} className={className}>{card}</div>
        );
      })}
    </div>
  );
}
