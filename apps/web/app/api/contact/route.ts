import { NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@triaji/shared/supabase';
import { sendEmail } from '@triaji/shared/lib/email/client';
import { allowBookingAttempt } from '@/lib/booking/throttle';
import {
  contactEmail,
  readContactMessage,
  type ContactError,
  type ContactField,
  type ContactMessage,
} from '@/lib/contact/message';

export const dynamic = 'force-dynamic';

/** Per 10 minutes. The address limit is higher: offices and mobile networks share one. */
const LIMITS = { perIp: 10, perPhone: 3 };

const EMAIL_TIMEOUT_MS = 10_000;

const refuse = (status: number, error: ContactError, field?: ContactField) =>
  NextResponse.json({ error, ...(field ? { field } : {}) }, { status });

/**
 * Public contact form. The message is stored first and only then emailed to the
 * team, so success means it was stored; how the email went is kept on the row.
 * Logs carry the row id and error codes, never what the visitor typed.
 */
export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return refuse(400, 'invalid');
  }

  const read = readContactMessage(body);
  if (!read.ok) return refuse(400, 'invalid', read.field);
  const message = read.value;

  if (!(await allowBookingAttempt('contact', request, message.phone.replace(/\D/g, ''), LIMITS))) {
    return refuse(429, 'too_many');
  }

  try {
    const supabase = createServerClient();
    const { data, error } = await supabase.from('contact_messages').insert(message).select('id').single();
    if (error || !data) {
      console.error('[contact] message not stored:', error?.code || 'no answer from the database');
      return refuse(500, 'failed');
    }

    const id = data.id as string;
    await emailTeam(supabase, id, message).catch(() =>
      console.error('[contact] email result not recorded for message', id)
    );
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[contact] message not stored:', err instanceof Error ? err.name : 'unknown error');
    return refuse(500, 'failed');
  }
}

/** Email the stored message to the team and note the outcome on its row. */
async function emailTeam(
  supabase: ReturnType<typeof createServerClient>,
  id: string,
  message: ContactMessage
) {
  const result = await sendEmail({ ...contactEmail(id, message), timeoutMs: EMAIL_TIMEOUT_MS });
  if (!result.success) console.error('[contact] team email failed for message', id);

  const { error } = await supabase
    .from('contact_messages')
    .update({
      email_status: result.success ? 'sent' : 'failed',
      email_error: result.success ? null : (result.error ?? 'Unknown email error').slice(0, 500),
      email_attempted_at: new Date().toISOString(),
    })
    .eq('id', id);
  if (error) throw new Error('email result not recorded');
}
