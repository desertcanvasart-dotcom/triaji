/**
 * Tells the platform admins that a facility is waiting for their approval:
 * one that signed up from outside, or one a doctor added to their own login.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { sendEmail } from '@triaji/shared/lib/email/client';
import { adminUrl } from '@/lib/admin-url';
import { CONTACT_EMAIL, escapeHtml } from '@/lib/contact/message';

const TYPE_LABEL: Record<string, string> = {
  hospital: 'Hospital',
  clinic: 'Clinic',
  lab: 'Laboratory',
  radiology: 'Radiology center',
  pharmacy: 'Pharmacy',
  insurance: 'Insurance company',
};

export interface FacilityRequest {
  name: string;
  type: string;
  from: 'signup' | 'doctor';
  contactName: string;
  email?: string | null;
  phone?: string | null;
}

/** Never throws: the request is already saved, and it is listed in the panel either way. */
export async function alertAdminsOfFacilityRequest(
  supabase: SupabaseClient,
  request: FacilityRequest
): Promise<void> {
  try {
    const { data: admins, error } = await supabase
      .from('admin_users')
      .select('email')
      .eq('role', 'platform_admin')
      .eq('is_active', true);
    if (error) console.error('[facility request] admins not read:', error.message);
    const emails = (admins ?? []).map((a) => a.email as string).filter(Boolean);
    // Nobody to tell is no reason to lose the alert.
    const recipients = emails.length > 0 ? [...new Set(emails)] : [CONTACT_EMAIL];

    const type = TYPE_LABEL[request.type] ?? request.type;
    const link = `${adminUrl()}/provider-approvals`;
    const rows: Array<[string, string]> = [
      ['Facility', request.name],
      ['Type', type],
      ['Requested by', request.contactName],
      ...(request.email ? [['Email', request.email] as [string, string]] : []),
      ...(request.phone ? [['Phone', request.phone] as [string, string]] : []),
      ['Came from', request.from === 'doctor' ? 'A doctor who already has a clinic' : 'The public signup form'],
    ];

    const results = await Promise.all(
      recipients.map((to) =>
        sendEmail({
          to,
          subject: `New facility waiting for approval: ${type}`,
          text: `${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\nReview it: ${link}`,
          html: `<div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;color:#1A2F4A;line-height:1.6">
<h2 style="color:#0d9488;margin:0 0 16px">New facility waiting for approval</h2>
${rows.map(([k, v]) => `<p style="margin:0 0 6px"><strong>${k}:</strong> <bdi>${escapeHtml(v)}</bdi></p>`).join('\n')}
<p style="margin:20px 0"><a href="${link}" style="display:inline-block;background:#0d9488;color:#fff;text-decoration:none;font-weight:600;padding:12px 24px;border-radius:12px">Review the request</a></p>
</div>`,
          timeoutMs: 10_000,
        })
      )
    );
    const failed = results.filter((r) => !r.success);
    if (failed.length > 0) console.error(`[facility request] ${failed.length} alert(s) not sent:`, failed[0]!.error);
  } catch (err) {
    console.error('[facility request] alert not sent:', err instanceof Error ? err.message : 'unknown error');
  }
}
