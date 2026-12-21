import { requireAdmin } from '@/lib/auth/session';
import ProviderInsuranceDashboard from '@/components/insurance/ProviderInsuranceDashboard';
import PageHeader from '@/components/clinic/PageHeader';

export default async function ClinicBillingInsurancePage() {
  const admin = await requireAdmin();
  const tenantId = admin.tenant_id;

  if (!tenantId) {
    return (
      <div className="text-center py-20">
        <span className="text-4xl mb-3 block">⚠️</span>
        <p className="text-gray-500">لا يوجد عيادة مرتبطة بحسابك</p>
      </div>
    );
  }

  return (
    <div>
      <PageHeader icon="🛡️" title="مطالبات التأمين" />
      <ProviderInsuranceDashboard tenantId={tenantId} />
    </div>
  );
}
