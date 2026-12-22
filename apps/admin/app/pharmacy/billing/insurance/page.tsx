import { redirect } from 'next/navigation';
import { requireAdmin } from '@/lib/auth/session';
import { canBill } from '@/lib/billing/provider-invoices';
import ProviderInsurance from '@/components/billing/ProviderInsurance';

export default async function PharmacyInsurancePage() {
  const admin = await requireAdmin();
  if (!canBill('pharmacy', admin.role)) redirect('/pharmacy/dashboard');
  if (!admin.tenant_id) {
    return (
      <div className="py-20 text-center">
        <span className="mb-3 block text-4xl">⚠️</span>
        <p className="text-gray-600">لا توجد صيدلية مرتبطة بحسابك</p>
      </div>
    );
  }
  return <ProviderInsurance kind="pharmacy" />;
}
