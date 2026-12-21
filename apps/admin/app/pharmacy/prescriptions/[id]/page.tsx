import { requireAdmin } from '@/lib/auth/session';
import PrescriptionDetail from '@/components/pharmacy/PrescriptionDetail';

interface PrescriptionDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function PrescriptionDetailPage({ params }: PrescriptionDetailPageProps) {
  const admin = await requireAdmin();
  const { id } = await params;
  const tenantId = admin.tenant_id;

  if (!tenantId) {
    return (
      <div className="text-center py-20">
        <span className="text-4xl mb-3 block">&#9888;&#65039;</span>
        <p className="text-gray-500">لا توجد صيدلية مرتبطة بحسابك</p>
      </div>
    );
  }

  return (
    <div>
      <h1 className="relative ps-4 text-2xl font-bold text-ink mb-4 before:absolute before:start-0 before:top-1 before:bottom-1 before:w-1.5 before:rounded-full before:bg-gradient-to-b before:from-purple-400 before:to-purple-700 before:content-['']">تفاصيل الوصفة</h1>
      <PrescriptionDetail routingId={id} />
    </div>
  );
}
