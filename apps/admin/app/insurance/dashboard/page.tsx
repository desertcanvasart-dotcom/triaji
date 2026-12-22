import { requireAdmin } from '@/lib/auth/session';
import PageHeader from '@/components/ui/PageHeader';
import InsuranceDashboard from '@/components/insurance/InsuranceDashboard';

export default async function InsuranceDashboardPage() {
  const admin = await requireAdmin();
  const tenantId = admin.tenant_id;

  if (!tenantId) {
    return (
      <div className="text-center py-20">
        <span className="text-4xl mb-3 block">⚠️</span>
        <p className="text-gray-500">لا توجد شركة تأمين مرتبطة بحسابك</p>
      </div>
    );
  }

  return (
    <div dir="rtl">
      <PageHeader icon="🛡️" title="لوحة التحكم" />
      <InsuranceDashboard />
    </div>
  );
}
