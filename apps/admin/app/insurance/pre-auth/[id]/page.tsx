import { requireAdmin } from '@/lib/auth/session';
import PreAuthDetail from '@/components/insurance/PreAuthDetail';

export default async function InsurancePreAuthDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();
  const { id } = await params;

  return <PreAuthDetail requestId={id} />;
}
