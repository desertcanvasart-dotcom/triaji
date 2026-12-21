import { NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@triaji/shared/supabase';
import { normalizePatientPhone } from '@triaji/shared/constants/phone';
import { getAuthenticatedPatient } from '@/lib/auth/get-patient';
import { allowBookingAttempt } from '@/lib/booking/throttle';
import {
  MSG_T,
  PAGE,
  PATIENT_SEND_LIMIT,
  isUuid,
  parseBody,
  patientMayWrite,
  postMessage,
  type Locale,
  type MessageRow,
  type ThreadRow,
} from '@/lib/messages';

export const dynamic = 'force-dynamic';

/** Conversations are keyed by the normalised 01… number (migration 090's check). */
const threadPhone = (phone: string) => normalizePatientPhone(phone) ?? phone;

/**
 * One conversation, seen by the signed-in patient.
 *
 * GET  — latest messages (`?after=<iso>` → only newer); marks it read.
 * POST {body} — reply (not when the doctor closed the conversation).
 */

type Ctx = { params: Promise<{ id: string }> };

async function ownThread(id: string) {
  const patient = await getAuthenticatedPatient();
  if (!patient || !isUuid(id)) return { patient, thread: null };
  const { data } = await createServerClient()
    .from('doctor_patient_threads')
    .select('*')
    .eq('id', id)
    .eq('patient_phone', threadPhone(patient.phone))
    .maybeSingle();
  return { patient, thread: (data as ThreadRow | null) ?? null };
}

export async function GET(request: NextRequest, { params }: Ctx) {
  const locale: Locale = request.nextUrl.searchParams.get('locale') === 'en' ? 'en' : 'ar';
  const { patient, thread } = await ownThread((await params).id);
  if (!patient) return NextResponse.json({ error: MSG_T.unauthorized[locale] }, { status: 401 });
  if (!thread) return NextResponse.json({ error: MSG_T.notFound[locale] }, { status: 404 });

  const supabase = createServerClient();
  const after = request.nextUrl.searchParams.get('after');
  let query = supabase
    .from('doctor_patient_messages')
    .select('id, thread_id, sender, sender_name, body, created_at')
    .eq('thread_id', thread.id)
    .order('created_at', { ascending: false })
    .limit(PAGE);
  if (after && !Number.isNaN(Date.parse(after))) query = query.gt('created_at', after);
  const [{ data, error }, { data: doctor }, may] = await Promise.all([
    query,
    supabase.from('doctors').select('name_ar, name_en, title_ar').eq('id', thread.doctor_id).maybeSingle(),
    thread.status === 'open'
      ? patientMayWrite(supabase, thread.doctor_id, patient.phone, patient.patientId)
      : Promise.resolve('ok' as const),
  ]);
  if (error) return NextResponse.json({ error: MSG_T.failed[locale] }, { status: 500 });

  if (thread.patient_unread > 0 || !thread.patient_read_at || (thread.last_message_at && thread.patient_read_at < thread.last_message_at)) {
    await supabase
      .from('doctor_patient_threads')
      .update({ patient_unread: 0, patient_read_at: new Date().toISOString() })
      .eq('id', thread.id);
  }

  return NextResponse.json({
    thread: {
      id: thread.id,
      doctor_id: thread.doctor_id,
      doctor: {
        name_ar: (doctor?.name_ar as string | null) ?? null,
        name_en: (doctor?.name_en as string | null) ?? null,
        title_ar: (doctor?.title_ar as string | null) ?? null,
      },
      // Chat turned off, or the window after the last visit ended, reads
      // like a closed conversation for the patient, with its own note.
      status: may === 'ok' ? thread.status : 'closed',
      closed_note: may === 'off' ? MSG_T.chatOff[locale] : may === 'expired' ? MSG_T.chatExpired[locale] : null,
      doctor_read_at: thread.doctor_read_at,
    },
    // Assistants write on the doctor's behalf; the patient sees the practice.
    messages: ((data ?? []) as MessageRow[]).reverse().map((m) => ({
      id: m.id,
      mine: m.sender === 'patient',
      sender: m.sender,
      sender_name: m.sender === 'assistant' ? m.sender_name : null,
      body: m.body,
      created_at: m.created_at,
    })),
  });
}

export async function POST(request: NextRequest, { params }: Ctx) {
  let locale: Locale = 'ar';
  try {
    const body = (await request.json()) as { body?: unknown; locale?: unknown };
    locale = body.locale === 'en' ? 'en' : 'ar';
    const { patient, thread } = await ownThread((await params).id);
    if (!patient) return NextResponse.json({ error: MSG_T.unauthorized[locale] }, { status: 401 });
    if (!thread) return NextResponse.json({ error: MSG_T.notFound[locale] }, { status: 404 });
    if (thread.status === 'closed') return NextResponse.json({ error: MSG_T.closed[locale] }, { status: 409 });

    const may = await patientMayWrite(createServerClient(), thread.doctor_id, patient.phone, patient.patientId);
    if (may !== 'ok') {
      return NextResponse.json({ error: (may === 'off' ? MSG_T.chatOff : MSG_T.chatExpired)[locale] }, { status: 403 });
    }

    const text = parseBody(body.body);
    if (!text) return NextResponse.json({ error: MSG_T.body[locale] }, { status: 400 });
    if (!(await allowBookingAttempt('messages', request, patient.phone, { perIp: 120, perPhone: PATIENT_SEND_LIMIT }))) {
      return NextResponse.json({ error: MSG_T.tooMany[locale] }, { status: 429 });
    }

    const supabase = createServerClient();
    const { data: me } = await supabase.from('patients').select('name_ar').eq('id', patient.patientId).maybeSingle();
    const posted = await postMessage(supabase, thread.id, 'patient', (me?.name_ar as string | null) ?? null, text);
    if ('error' in posted) {
      if (posted.error === 'closed') return NextResponse.json({ error: MSG_T.closed[locale] }, { status: 409 });
      return NextResponse.json({ error: MSG_T.failed[locale] }, { status: 500 });
    }
    return NextResponse.json({ success: true, message: { ...posted.message, mine: true } }, { status: 201 });
  } catch (err) {
    console.error('[patient/messages] reply failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: MSG_T.failed[locale] }, { status: 500 });
  }
}
