import { requireAdmin } from '@/lib/auth/session';
import ClaimForm from '@/components/clinic/ClaimForm';
import NoClinic from '@/components/clinic/NoClinic';
import PageHeader from '@/components/ui/PageHeader';

/** ?invoice=<id> opens that invoice's claim to change it. */
export default async function CreateClaimPage({
  searchParams,
}: {
  searchParams: Promise<{ invoice?: string | string[] }>;
}) {
  const admin = await requireAdmin();
  if (!admin.tenant_id) return <NoClinic />;
  const { invoice } = await searchParams;
  const id = typeof invoice === 'string' && invoice ? invoice : null;

  return (
    <div>
      <PageHeader
        icon="🛡️"
        title={id ? 'تعديل مطالبة تأمين' : 'مطالبة من فاتورة'}
        subtitle="حدد الجزء اللي على شركة التأمين، والباقي هيتحسب على المريض."
      />
      <ClaimForm key={id ?? 'new'} invoiceId={id} />
    </div>
  );
}
