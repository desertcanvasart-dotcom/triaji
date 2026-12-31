import type { SupabaseClient } from '@supabase/supabase-js';
import type { AdminUser } from '@/lib/auth/types';

export interface CallbackRequest {
  id: string;
  patient_name: string;
  phone: string;
  specialty: string | null;
  urgency_level: string | null;
  status: 'new' | 'done' | 'cancelled';
  handled_by_name: string | null;
  handled_at: string | null;
  created_at: string;
}

/** Hospital staff who see patients' numbers. The platform admin is the operator. */
export const canCallPatients = (admin: AdminUser) =>
  admin.role === 'platform_admin' ||
  (['tenant_admin', 'tenant_manager'].includes(admin.role) && Boolean(admin.tenant_id));

/** Waiting requests first (oldest on top), then the ones already handled. Null when they could not be read. */
export async function listCallbackRequests(
  supabase: SupabaseClient,
  admin: AdminUser,
  tenantFilter?: string
): Promise<CallbackRequest[] | null> {
  if (!canCallPatients(admin)) return [];
  const tenantId = admin.role === 'platform_admin' ? tenantFilter : admin.tenant_id;
  const read = (waiting: boolean) => {
    let query = supabase
      .from('callback_requests')
      .select('id, patient_name, phone, specialty_id, urgency_level, status, handled_by_name, handled_at, created_at')
      .in('status', waiting ? ['new'] : ['done', 'cancelled'])
      .order('created_at', { ascending: waiting })
      .limit(waiting ? 200 : 20);
    if (tenantId) query = query.eq('tenant_id', tenantId);
    return query;
  };
  const [waiting, handled, specialties] = await Promise.all([
    read(true),
    read(false),
    supabase.from('specialties').select('id, name_en'),
  ]);
  const error = waiting.error ?? handled.error;
  if (error) {
    console.error('[callback requests] list failed:', error.code, error.message);
    return null;
  }
  const names = new Map((specialties.data ?? []).map((s) => [s.id as string, s.name_en as string]));
  return [...waiting.data!, ...handled.data!].map(({ specialty_id, ...row }) => ({
    ...row,
    specialty: names.get(specialty_id as string) ?? null,
  })) as CallbackRequest[];
}
