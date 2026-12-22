import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import type { AdminUser } from './types';

/**
 * May this admin open the doctor (`view`), or change them (`change`)?
 * Platform admins: always. Everyone else: only a doctor of their own facility;
 * a doctor who also works there from another facility can be viewed, not changed.
 */
export async function mayUse(admin: AdminUser, doctorId: string, action: 'view' | 'change'): Promise<boolean> {
  if (admin.role === 'platform_admin') return true;
  if (!admin.tenant_id) return false;
  const supabase = createAdminClient();
  const { data: own } = await supabase
    .from('doctors')
    .select('id')
    .eq('id', doctorId)
    .eq('tenant_id', admin.tenant_id)
    .maybeSingle();
  if (own) return true;
  if (action === 'change') return false;
  const { data: shared } = await supabase
    .from('doctor_tenants')
    .select('doctor_id')
    .eq('doctor_id', doctorId)
    .eq('tenant_id', admin.tenant_id)
    .maybeSingle();
  return !!shared;
}

export const doctorNotFound = () => NextResponse.json({ error: 'Doctor not found.' }, { status: 404 });
