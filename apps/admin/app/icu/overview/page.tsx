import { requirePlatformAdmin } from '@/lib/auth/session';
import IcuNationalOverview from '@/components/icu/IcuNationalOverview';
import PageHeader from '@/components/ui/PageHeader';

export default async function IcuOverviewPage() {
  await requirePlatformAdmin();

  return (
    <div className="space-y-6">
      <PageHeader
        className="!mb-0"
        icon="🗺️"
        title="ICU National Overview"
        subtitle="Platform-wide ICU bed availability across all registered hospitals."
      />
      <IcuNationalOverview />
    </div>
  );
}
