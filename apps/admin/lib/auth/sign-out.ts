import { getSupabaseBrowser } from '@/lib/supabase/browser';

/**
 * Sign out of this panel in this browser only. Supabase's default ends every
 * session of the login, which also signed a clinic owner out of the doctor
 * portal and of their other devices.
 */
export async function signOutHere(): Promise<void> {
  await getSupabaseBrowser().auth.signOut({ scope: 'local' });
  // Clear the httpOnly session cookies server-side (JS can't clear httpOnly).
  await fetch('/api/admin/auth/session', { method: 'DELETE' });
}
