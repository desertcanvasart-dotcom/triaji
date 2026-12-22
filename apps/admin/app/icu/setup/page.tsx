import { requireAdmin } from '@/lib/auth/session';
import { redirect } from 'next/navigation';
import IcuUnitsSetup from '@/components/icu/IcuUnitsSetup';
import PageHeader from '@/components/ui/PageHeader';

export default async function IcuSetupPage() {
  const admin = await requireAdmin();

  // Only tenant_admin (and platform_admin via layout) can access setup
  if (admin.role !== 'tenant_admin' && admin.role !== 'platform_admin') {
    redirect('/icu/beds');
  }

  return (
    <div>
      <PageHeader icon="🏥" title="ICU Setup" subtitle="Configure your hospital ICU units and bed capacity." />
      <IcuUnitsSetup />
    </div>
  );
}
