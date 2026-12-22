import { requireAdmin } from '@/lib/auth/session';
import PageHeader from '@/components/ui/PageHeader';
import PreAuthQueue from '@/components/insurance/PreAuthQueue';

export default async function Page() {
  await requireAdmin();
  return (
    <div dir="rtl">
      <PageHeader icon="📋" title="الموافقات المسبقة" subtitle="طلبات الأطباء قبل الإجراء. العاجل له مهلة أقصر." />
      <PreAuthQueue />
    </div>
  );
}
