import { requireAdmin } from '@/lib/auth/session';
import VerificationQueue from '@/components/insurance/VerificationQueue';

export default async function InsuranceVerificationsPage() {
  await requireAdmin();

  return (
    <div>
      <h1 className="relative ps-4 text-2xl font-bold text-ink mb-4 before:absolute before:start-0 before:top-1 before:bottom-1 before:w-1.5 before:rounded-full before:bg-gradient-to-b before:from-teal-400 before:to-teal-700 before:content-['']">التحقق من البوليصات</h1>
      <VerificationQueue />
    </div>
  );
}
