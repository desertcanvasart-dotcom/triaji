import { requireAdmin } from '@/lib/auth/session';
import { createAdminClient } from '@/lib/supabase/server';
import { isPlatformAdmin } from '@/lib/auth/types';
import { bookingsAwaitingPayment } from '@triaji/shared/lib/booking/awaiting-payment';
import DashboardView, { type StatCard } from '@/components/dashboard/DashboardView';

export default async function DashboardPage() {
  const admin = await requireAdmin();
  const supabase = createAdminClient();
  const tenantId = admin.tenant_id;
  const isPA = isPlatformAdmin(admin.role);

  // Fetch stats
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const weekAgo = new Date(today);
  weekAgo.setDate(weekAgo.getDate() - 7);
  const monthAgo = new Date(today);
  monthAgo.setDate(monthAgo.getDate() - 30);

  // Doctors count
  let doctorsQuery = supabase
    .from('doctors')
    .select('id', { count: 'exact', head: true })
    .eq('is_active', true);
  if (!isPA && tenantId) {
    doctorsQuery = doctorsQuery.eq('tenant_id', tenantId);
  }
  const { count: doctorCount } = await doctorsQuery;

  // Today's bookings
  let todayBookingsQuery = supabase
    .from('bookings')
    .select('id', { count: 'exact', head: true })
    .gte('appointment_datetime', today.toISOString())
    .lt('appointment_datetime', new Date(today.getTime() + 86400000).toISOString());
  if (!isPA && tenantId) {
    todayBookingsQuery = todayBookingsQuery.eq('tenant_id', tenantId);
  }
  const { count: todayBookings } = await todayBookingsQuery;

  // Pending bookings
  let pendingQuery = supabase
    .from('bookings')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'pending');
  if (!isPA && tenantId) {
    pendingQuery = pendingQuery.eq('tenant_id', tenantId);
  }
  const { count: pendingBookings } = await pendingQuery;

  // Week sessions
  let sessionsQuery = supabase
    .from('triage_sessions')
    .select('id', { count: 'exact', head: true })
    .gte('created_at', weekAgo.toISOString());
  if (!isPA && tenantId) {
    sessionsQuery = sessionsQuery.eq('tenant_id', tenantId);
  }
  const { count: weekSessions } = await sessionsQuery;

  const tenantStats: StatCard[] = [
    { label: "Today's Bookings", value: todayBookings ?? 0, icon: '📅', tone: 'teal', href: '/bookings' },
    { label: 'Triage Sessions (7d)', value: weekSessions ?? 0, icon: '💬', tone: 'green' },
    { label: 'Pending Bookings', value: pendingBookings ?? 0, icon: '⏳', tone: 'amber', href: '/bookings' },
    { label: 'Active Doctors', value: doctorCount ?? 0, icon: '👨‍⚕️', tone: 'coral', href: '/doctors' },
  ];

  // Platform admin extra stats
  let platformStats: StatCard[] = [];
  if (isPA) {
    const { count: tenantCount } = await supabase
      .from('tenants')
      .select('id', { count: 'exact', head: true })
      .eq('is_active', true);

    const { count: totalSessions } = await supabase
      .from('triage_sessions')
      .select('id', { count: 'exact', head: true });

    const { count: totalBookings } = await supabase
      .from('bookings')
      .select('id', { count: 'exact', head: true });

    const { count: kbDocs } = await supabase
      .from('kb_documents')
      .select('id', { count: 'exact', head: true })
      .eq('is_active', true);

    platformStats = [
      { label: 'Active Tenants', value: tenantCount ?? 0, icon: '🏢', tone: 'teal', href: '/tenants' },
      { label: 'Total Sessions', value: totalSessions ?? 0, icon: '📊', tone: 'green' },
      { label: 'Total Bookings', value: totalBookings ?? 0, icon: '📋', tone: 'amber' },
      { label: 'KB Documents', value: kbDocs ?? 0, icon: '📚', tone: 'coral', href: '/knowledge-base' },
    ];
  }

  // Recent bookings
  let recentQuery = supabase
    .from('bookings')
    .select(`
      id,
      appointment_datetime,
      status,
      created_at,
      patients:patient_id(name_ar, phone_number),
      doctors!inner(name_ar, name_en)
    `)
    .order('created_at', { ascending: false })
    .limit(10);
  if (!isPA && tenantId) {
    recentQuery = recentQuery.eq('tenant_id', tenantId);
  }
  const { data: recentBookings } = await recentQuery;

  const awaiting = await bookingsAwaitingPayment(supabase, recentBookings ?? []);

  return (
    <DashboardView
      stats={tenantStats}
      platformStats={platformStats}
      bookings={(recentBookings ?? []).map((b) => {
        const doctor = b.doctors as unknown as { name_ar: string; name_en: string } | null;
        const patient = (Array.isArray(b.patients) ? b.patients[0] : b.patients) as
          | { name_ar?: string | null; phone_number?: string | null }
          | null
          | undefined;
        return {
          id: b.id as string,
          patient: patient?.name_ar ?? (patient?.phone_number ? maskPhone(patient.phone_number) : '—'),
          doctor: doctor?.name_ar ?? doctor?.name_en ?? '—',
          at: b.appointment_datetime as string | null,
          status: awaiting.has(b.id as string) ? 'awaiting_payment' : (b.status as string),
        };
      })}
    />
  );
}

function maskPhone(phone: string): string {
  if (phone.length < 6) return phone;
  return phone.slice(0, 3) + '*'.repeat(phone.length - 6) + phone.slice(-3);
}
