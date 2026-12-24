import { NextRequest, NextResponse } from 'next/server';
import { normalizePatientPhone } from '@triaji/shared/constants/phone';
import { createServerClient } from '@triaji/shared/supabase';
import { allowBookingAttempt } from '@/lib/booking/throttle';

export const dynamic = 'force-dynamic';

const refuse = (status: number, error: string) => NextResponse.json({ error }, { status });

/**
 * POST /api/session/callback — { sessionId, name, phone }
 *
 * The hospital had no doctor to offer, so the patient asks its staff to phone.
 * The hospital, specialty and urgency come from the chat itself, never from the
 * caller. Emergencies are refused: they must not wait for a call. Logs carry
 * error codes only, never the name or number.
 */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const sessionId = body?.['sessionId'];
  const name = typeof body?.['name'] === 'string' ? body['name'].trim() : '';
  const phone = normalizePatientPhone(body?.['phone']);
  if (typeof sessionId !== 'string' || !sessionId) return refuse(400, 'invalid');
  if (name.length < 2 || name.length > 100) return refuse(400, 'name');
  if (!phone?.startsWith('01')) return refuse(400, 'phone');

  if (!(await allowBookingAttempt('callback', request, phone))) return refuse(429, 'too_many');

  const supabase = createServerClient();
  const { data: session, error } = await supabase
    .from('triage_sessions')
    .select('tenant_id, status, emergency_triggered, determined_specialty_id, urgency_level')
    .eq('id', sessionId)
    .maybeSingle();
  if (error) {
    console.error('[callback request] chat not read:', error.code);
    return refuse(500, 'failed');
  }
  if (!session?.tenant_id || session.status !== 'completed' || session.emergency_triggered) {
    return refuse(409, 'not_available');
  }

  const { error: insertError } = await supabase.from('callback_requests').insert({
    tenant_id: session.tenant_id,
    session_id: sessionId,
    patient_name: name,
    phone,
    specialty_id: session.determined_specialty_id,
    urgency_level: session.urgency_level,
  });
  // One request per chat: sent again before staff called, it corrects the first.
  const failure =
    insertError?.code === '23505'
      ? (
          await supabase
            .from('callback_requests')
            .update({ patient_name: name, phone })
            .eq('session_id', sessionId)
            .eq('status', 'new')
        ).error
      : insertError;
  if (failure) {
    console.error('[callback request] not saved:', failure.code);
    return refuse(500, 'failed');
  }
  return NextResponse.json({ success: true });
}
