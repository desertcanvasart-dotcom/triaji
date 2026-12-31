import type { SupabaseClient } from '@supabase/supabase-js';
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
  const site = process.env['NEXT_PUBLIC_APP_URL'] || 'https://doctortrio.online';
  // The portal asks for a sign-in itself when there is none.
  return `${site.replace(/\/+$/, '')}/ar/doctor/dashboard`;
}
