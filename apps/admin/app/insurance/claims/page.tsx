import { requireAdmin } from '@/lib/auth/session';
import PageHeader from '@/components/ui/PageHeader';
import ClaimsQueue from '@/components/insurance/ClaimsQueue';

export default async function Page() {
  await requireAdmin();
  return (
    <div dir="rtl">
      <PageHeader icon="📄" title="المطالبات" subtitle="المطالبات اللي بعتها مقدمي الخدمة، وقرارك في كل واحدة." />
      <ClaimsQueue />
    </div>
  );
}
