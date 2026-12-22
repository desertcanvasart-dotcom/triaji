import Link from 'next/link';
import { requireAdmin } from '@/lib/auth/session';
import ClinicClaims from '@/components/clinic/ClinicClaims';
import NoClinic from '@/components/clinic/NoClinic';
import PageHeader from '@/components/ui/PageHeader';

export default async function ClinicBillingInsurancePage() {
  const admin = await requireAdmin();
  if (!admin.tenant_id) return <NoClinic />;

  return (
    <div>
      <PageHeader
        icon="🛡️"
        title="مطالبات التأمين"
        subtitle="الجزء اللي على شركات التأمين من فواتير العيادة، ووصل لفين."
        action={
          <>
            <Link
              href="/clinic/billing/insurance/create-claim"
              className="rounded-xl bg-white px-4 py-2 text-sm font-bold text-teal-800 hover:bg-teal-50"
            >
              مطالبة من فاتورة
            </Link>
            <Link
              href="/clinic/billing/insurance/bulk-import"
              className="rounded-xl bg-white/15 px-4 py-2 text-sm font-bold text-white ring-1 ring-white/40 hover:bg-white/25"
            >
              استيراد من الفواتير
            </Link>
          </>
        }
      />
      <ClinicClaims />
    </div>
  );
}
