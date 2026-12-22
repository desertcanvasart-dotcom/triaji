import { requireAdmin } from '@/lib/auth/session';
import PageHeader from '@/components/ui/PageHeader';
import VerificationQueue from '@/components/insurance/VerificationQueue';

export default async function Page() {
  await requireAdmin();
  return (
    <div dir="rtl">
      <PageHeader icon="🪪" title="التحقق من البوليصات" subtitle="كروت تأمين ضافها المرضى ومستنية مراجعتك." />
      <VerificationQueue />
    </div>
  );
}
