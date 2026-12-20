import { requireAdmin } from '@/lib/auth/session';
import { createAdminClient } from '@/lib/supabase/server';
import DayView from '@/components/clinic/DayView';

export default async function ClinicDayPage() {
  const admin = await requireAdmin();
  const tenantId = admin.tenant_id;
  if (!tenantId) {
    return (
      <div className="text-center py-20">
        <span className="text-4xl mb-3 block">⚠️</span>
        <p className="text-gray-500">لا يوجد عيادة مرتبطة بحسابك</p>
      </div>
    );
  }

  const supabase = createAdminClient();
  const [{ data: config }, { data: doctors }] = await Promise.all([
    supabase.from('tenant_config').select('clinic_booking_mode').eq('tenant_id', tenantId).single(),
    supabase
      .from('doctors')
      .select('id, name_ar')
      .eq('tenant_id', tenantId)
      .eq('is_active', true)
      .order('name_ar', { ascending: true }),
  ]);

  return (
    <DayView
      tenantId={tenantId}
      doctors={(doctors ?? []).map((d) => ({ id: d.id as string, name_ar: d.name_ar as string }))}
      bookingMode={config?.clinic_booking_mode ?? 'walk_in_only'}
    />
  );
}
