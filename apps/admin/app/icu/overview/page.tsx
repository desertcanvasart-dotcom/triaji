import { requirePlatformAdmin } from '@/lib/auth/session';
import IcuNationalOverview from '@/components/icu/IcuNationalOverview';

export default async function IcuOverviewPage() {
  await requirePlatformAdmin();

  return (
    <div className="p-6 md:p-8 space-y-6">
      <div>
        <h1 className="relative ps-4 text-2xl font-bold text-ink before:absolute before:start-0 before:top-1 before:bottom-1 before:w-1.5 before:rounded-full before:bg-gradient-to-b before:from-teal-400 before:to-teal-700 before:content-['']">ICU National Overview</h1>
        <p className="text-gray-500 mt-1">
          Platform-wide ICU bed availability across all registered hospitals.
        </p>
      </div>
      <IcuNationalOverview />
    </div>
  );
}
