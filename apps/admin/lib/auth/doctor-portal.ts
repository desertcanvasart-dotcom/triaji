import type { SupabaseClient } from '@supabase/supabase-js';
import { siteUrl } from '@/lib/site-url';
import type { AdminRole } from './types';

/** The doctor portal's address, for a clinic owner whose login is also a verified doctor's. */
export async function doctorPortalUrl(
  supabase: SupabaseClient,
  admin: { id: string; role: AdminRole }
): Promise<string | null> {
  if (admin.role !== 'clinic_owner') return null;
  const { data } = await supabase
    .from('doctor_accounts')
    .select('id')
    .eq('id', admin.id)
    .eq('verification_status', 'verified')
    .maybeSingle();
  if (!data) return null;
  // The portal asks for a sign-in itself when there is none.
  return `${siteUrl()}/ar/doctor/dashboard`;
}
