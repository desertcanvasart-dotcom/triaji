import { requireAdmin } from '@/lib/auth/session';
import ClaimsBulkSend from '@/components/clinic/ClaimsBulkSend';
import NoClinic from '@/components/clinic/NoClinic';
import PageHeader from '@/components/ui/PageHeader';

export default async function BulkImportClaimsPage() {
  const admin = await requireAdmin();
  if (!admin.tenant_id) return <NoClinic />;

  return (
    <div>
      <PageHeader
        icon="🛡️"
        title="استيراد من الفواتير"
        subtitle="كل الفواتير اللي عليها تأمين ولسه ما اتبعتتش. علّم عليها وسجّل إرسالها مرة واحدة."
      />
      <ClaimsBulkSend />
    </div>
  );
}
