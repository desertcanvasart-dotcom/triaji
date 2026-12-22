import { requireAdmin } from '@/lib/auth/session';
import ClaimDetail from '@/components/insurance/ClaimDetail';

export default async function InsuranceClaimDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();
  const { id } = await params;

  return <ClaimDetail claimId={id} />;
}
