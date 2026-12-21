import { NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@triaji/shared/supabase';
import { normalizePatientPhone } from '@triaji/shared/constants/phone';
import { getAuthenticatedPatient } from '@/lib/auth/get-patient';
import { allowBookingAttempt } from '@/lib/booking/throttle';
import {
  MSG_T,
  PATIENT_SEND_LIMIT,
  isUuid,
  messagesTableMissing,
  parseBody,
  patientDoctors,
  patientMayWrite,
  postMessage,
  type Locale,
  type ThreadRow,
} from '@/lib/messages';

export const dynamic = 'force-dynamic';

/** Conversations are keyed by the normalised 01… number (migration 090's check). */
const threadPhone = (phone: string) => normalizePatientPhone(phone) ?? phone;

/**
 * The signed-in patient's messages.
 *
 * GET                    — their conversations, plus the doctors they may start one with.
 * POST {doctor_id, body} — message a doctor they booked with; reuses the conversation.
 *
 * A patient is their phone number: every `patients` row under it (clinic rows,
 * children) shares one inbox.
 */

export async function GET(request: NextRequest) {
  const locale: Locale = request.nextUrl.searchParams.get('locale') === 'en' ? 'en' : 'ar';
  const patient = await getAuthenticatedPatient();
  if (!patient) return NextResponse.json({ error: MSG_T.unauthorized[locale] }, { status: 401 });

  const supabase = createServerClient();
  const { data, error } = await supabase
    .from('doctor_patient_threads')
    .select('id, doctor_id, status, last_message_at, last_message_preview, last_sender, patient_unread')
    .eq('patient_phone', threadPhone(patient.phone))
    .not('last_message_at', 'is', null)
    .order('last_message_at', { ascending: false })
    .limit(100);
  if (error) {
    if (messagesTableMissing(error)) return NextResponse.json({ available: false, threads: [], doctors: [] });
    console.error('[patient/messages] list failed:', error.message);
    return NextResponse.json({ error: MSG_T.failed[locale] }, { status: 500 });
  }

  const threads = (data ?? []) as Pick<
    ThreadRow,
    'id' | 'doctor_id' | 'status' | 'last_message_at' | 'last_message_preview' | 'last_sender' | 'patient_unread'
  >[];
  const eligible = await patientDoctors(supabase, patient.phone, patient.patientId);
  const ids = [...new Set([...threads.map((t) => t.doctor_id), ...eligible.map((d) => d.doctor_id)])];
  const { data: doctors } = ids.length
    ? await supabase.from('doctors').select('id, name_ar, name_en, title_ar').in('id', ids)
    : { data: [] };
  const doctorById = new Map((doctors ?? []).map((d) => [d.id as string, d]));
  const named = (id: string) => {
    const d = doctorById.get(id);
    return { name_ar: (d?.name_ar as string | null) ?? null, name_en: (d?.name_en as string | null) ?? null, title_ar: (d?.title_ar as string | null) ?? null };
  };
  const withThread = new Set(threads.map((t) => t.doctor_id));

  return NextResponse.json({
    available: true,
    threads: threads.map((t) => ({
      id: t.id,
      doctor_id: t.doctor_id,
      doctor: named(t.doctor_id),
      status: t.status,
      last_message_at: t.last_message_at,
      last_message_preview: t.last_message_preview,
      last_sender: t.last_sender,
      unread: t.patient_unread,
    })),
    doctors: eligible.filter((d) => !withThread.has(d.doctor_id)).map((d) => ({ doctor_id: d.doctor_id, doctor: named(d.doctor_id) })),
  });
}

export async function POST(request: NextRequest) {
  let locale: Locale = 'ar';
  try {
    const body = (await request.json()) as { doctor_id?: unknown; body?: unknown; locale?: unknown };
    locale = body.locale === 'en' ? 'en' : 'ar';
    const patient = await getAuthenticatedPatient();
    if (!patient) return NextResponse.json({ error: MSG_T.unauthorized[locale] }, { status: 401 });

    const text = parseBody(body.body);
    if (!text) return NextResponse.json({ error: MSG_T.body[locale] }, { status: 400 });
    if (!isUuid(body.doctor_id)) return NextResponse.json({ error: MSG_T.notEligible[locale] }, { status: 400 });
    const doctorId = body.doctor_id;

    if (!(await allowBookingAttempt('messages', request, patient.phone, { perIp: 120, perPhone: PATIENT_SEND_LIMIT }))) {
      return NextResponse.json({ error: MSG_T.tooMany[locale] }, { status: 429 });
    }

    const supabase = createServerClient();
    const { data: existing, error: existingError } = await supabase
      .from('doctor_patient_threads')
      .select('id, status')
      .eq('doctor_id', doctorId)
      .eq('patient_phone', threadPhone(patient.phone))
      .maybeSingle();
    if (existingError && messagesTableMissing(existingError)) {
      return NextResponse.json({ error: MSG_T.notReady[locale] }, { status: 503 });
    }

    // The doctor's chat settings (on/off, days after the last visit) apply to
    // new and existing conversations alike.
    const may = await patientMayWrite(supabase, doctorId, patient.phone, patient.patientId);
    if (may === 'off') return NextResponse.json({ error: MSG_T.chatOff[locale] }, { status: 403 });
    if (may === 'expired') {
      const error = existing?.id ? MSG_T.chatExpired[locale] : MSG_T.notEligible[locale];
      return NextResponse.json({ error }, { status: 403 });
    }

    let threadId = existing?.id as string | undefined;
    if (!threadId) {
      const { data: me } = await supabase.from('patients').select('name_ar').eq('id', patient.patientId).maybeSingle();
      const { data: created, error } = await supabase
        .from('doctor_patient_threads')
        .upsert(
          {
            doctor_id: doctorId,
            patient_phone: threadPhone(patient.phone),
            patient_id: patient.patientId,
            patient_name: (me?.name_ar as string | null) ?? null,
            started_by: 'patient',
          },
          { onConflict: 'doctor_id,patient_phone', ignoreDuplicates: true }
        )
        .select('id');
      if (error) throw new Error(error.message);
      threadId = (created ?? [])[0]?.id as string | undefined;
      if (!threadId) {
        const { data: raced } = await supabase
          .from('doctor_patient_threads')
          .select('id')
          .eq('doctor_id', doctorId)
          .eq('patient_phone', threadPhone(patient.phone))
          .single();
        threadId = raced?.id as string;
      }
    }

    const { data: me } = await supabase.from('patients').select('name_ar').eq('id', patient.patientId).maybeSingle();
    const posted = await postMessage(supabase, threadId, 'patient', (me?.name_ar as string | null) ?? null, text);
    if ('error' in posted) {
      if (posted.error === 'closed') return NextResponse.json({ error: MSG_T.closed[locale] }, { status: 409 });
      return NextResponse.json({ error: MSG_T.failed[locale] }, { status: 500 });
    }
    return NextResponse.json({ success: true, thread_id: threadId, message: posted.message }, { status: 201 });
  } catch (err) {
    console.error('[patient/messages] send failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: MSG_T.failed[locale] }, { status: 500 });
  }
}
