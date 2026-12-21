import { requireAdmin } from '@/lib/auth/session';
import { createAdminClient } from '@/lib/supabase/server';
import ClinicDashboard from '@/components/clinic/ClinicDashboard';
import NowSeeing from '@/components/clinic/NowSeeing';

export default async function ClinicDashboardPage() {
  const admin = await requireAdmin();
  const tenantId = admin.tenant_id;

  if (!tenantId) {
    return (
      <div className="text-center py-20">
        <span className="text-4xl mb-3 block">&#9888;&#65039;</span>
        <p className="text-gray-500">لا يوجد عيادة مرتبطة بحسابك</p>
      </div>
    );
  }

  const { data: doctors } = await createAdminClient()
    .from('doctors')
    .select('id, name_ar')
    .eq('tenant_id', tenantId)
    .eq('is_active', true)
    .order('name_ar', { ascending: true });

  return (
    <div>
      <h1 className="relative ps-4 text-2xl font-bold text-ink mb-4 before:absolute before:start-0 before:top-1 before:bottom-1 before:w-1.5 before:rounded-full before:bg-gradient-to-b before:from-indigo-400 before:to-indigo-700 before:content-['']">لوحة التحكم</h1>
      <NowSeeing doctors={(doctors ?? []).map((d) => ({ id: d.id as string, name_ar: d.name_ar as string }))} />
      <ClinicDashboard tenantId={tenantId} />
    </div>
  );
}
