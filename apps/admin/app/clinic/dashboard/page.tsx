import { requireAdmin } from '@/lib/auth/session';
import { createAdminClient } from '@/lib/supabase/server';
import ClinicDashboard from '@/components/clinic/ClinicDashboard';
import NowSeeing from '@/components/clinic/NowSeeing';
import PageHeader from '@/components/clinic/PageHeader';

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
      <PageHeader icon="🏥" title="لوحة التحكم" />
      <NowSeeing doctors={(doctors ?? []).map((d) => ({ id: d.id as string, name_ar: d.name_ar as string }))} />
      <ClinicDashboard tenantId={tenantId} />
    </div>
  );
}
