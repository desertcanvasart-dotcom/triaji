import { NextRequest, NextResponse } from 'next/server';
import { authenticateDoctorWorkspace, getDoctorServiceClient } from '@/lib/auth/doctor-account';
import {
  MSG_T,
  doctorContactFor,
  isUuid,
  messagesTableMissing,
  notifyPatient,
  parseBody,
  plainDoctorName,
  postMessage,
  type Locale,
  type ThreadRow,
} from '@/lib/messages';

export const dynamic = 'force-dynamic';

/**
 * Doctor inbox (the doctor and their assistants).
 *
 * GET              — conversations, newest first. `?summary=1` → just the unread total.
 * POST {patient_id, body} — message a patient; reuses their conversation if one exists.
 */

const THREAD_COLUMNS =
  'id, doctor_id, patient_phone, patient_id, patient_name, status, started_by, last_message_at, last_message_preview, last_sender, doctor_unread, patient_unread, doctor_read_at, patient_read_at, patient_notified_at, created_at';

const masked = (phone: string) => `${phone.slice(0, 3)}****${phone.slice(-4)}`;

export async function GET(request: NextRequest) {
  const locale: Locale = request.nextUrl.searchParams.get('locale') === 'en' ? 'en' : 'ar';
  const account = await authenticateDoctorWorkspace(request);
  if (!account) return NextResponse.json({ error: MSG_T.unauthorized[locale] }, { status: 401 });
  if (!account.doctor_id) return NextResponse.json({ error: MSG_T.noProfile[locale] }, { status: 400 });

  const supabase = getDoctorServiceClient();
  if (request.nextUrl.searchParams.get('summary') === '1') {
    const { data, error } = await supabase
      .from('doctor_patient_threads')
      .select('doctor_unread')
      .eq('doctor_id', account.doctor_id)
      .gt('doctor_unread', 0);
    if (error) return NextResponse.json({ unread: 0, available: !messagesTableMissing(error) });
    return NextResponse.json({ unread: (data ?? []).reduce((s, r) => s + (r.doctor_unread as number), 0), available: true });
  }

  const { data, error } = await supabase
    .from('doctor_patient_threads')
    .select(THREAD_COLUMNS)
    .eq('doctor_id', account.doctor_id)
    .order('last_message_at', { ascending: false, nullsFirst: false })
    .limit(300);
  if (error) {
    if (messagesTableMissing(error)) return NextResponse.json({ available: false, threads: [] });
    console.error('[doctor/messages] list failed:', error.message);
    return NextResponse.json({ error: MSG_T.failed[locale] }, { status: 500 });
  }

  return NextResponse.json({
    available: true,
    viewer: { role: account.actor.role, name: account.actor.name },
    threads: ((data ?? []) as ThreadRow[]).map((t) => ({
      id: t.id,
      patient_name: t.patient_name,
      patient_phone: masked(t.patient_phone),
      status: t.status,
      last_message_at: t.last_message_at,
      last_message_preview: t.last_message_preview,
      last_sender: t.last_sender,
      unread: t.doctor_unread,
    })),
  });
}

export async function POST(request: NextRequest) {
  let locale: Locale = 'ar';
  try {
    const body = (await request.json()) as { patient_id?: unknown; body?: unknown; locale?: unknown };
    locale = body.locale === 'en' ? 'en' : 'ar';
    const account = await authenticateDoctorWorkspace(request);
    if (!account) return NextResponse.json({ error: MSG_T.unauthorized[locale] }, { status: 401 });
    if (!account.doctor_id) return NextResponse.json({ error: MSG_T.noProfile[locale] }, { status: 400 });

    const text = parseBody(body.body);
    if (!text) return NextResponse.json({ error: MSG_T.body[locale] }, { status: 400 });
    if (!isUuid(body.patient_id)) return NextResponse.json({ error: MSG_T.notPatient[locale] }, { status: 400 });

    const supabase = getDoctorServiceClient();
    const contact = await doctorContactFor(supabase, account.doctor_id, body.patient_id);
    if (!contact) return NextResponse.json({ error: MSG_T.notPatient[locale] }, { status: 403 });

    // One conversation per doctor and phone: insert, or reuse on conflict.
    const { data: inserted, error: insertError } = await supabase
      .from('doctor_patient_threads')
      .upsert(
        {
          doctor_id: account.doctor_id,
          patient_phone: contact.phone,
          patient_id: contact.patient_id,
          patient_name: contact.name,
          started_by: 'doctor',
        },
        { onConflict: 'doctor_id,patient_phone', ignoreDuplicates: true }
      )
      .select(THREAD_COLUMNS);
    if (insertError) {
      if (messagesTableMissing(insertError)) return NextResponse.json({ error: MSG_T.notReady[locale] }, { status: 503 });
      throw new Error(insertError.message);
    }
    let thread = ((inserted ?? []) as ThreadRow[])[0];
    if (!thread) {
      const { data: existing } = await supabase
        .from('doctor_patient_threads')
        .select(THREAD_COLUMNS)
        .eq('doctor_id', account.doctor_id)
        .eq('patient_phone', contact.phone)
        .single();
      thread = existing as ThreadRow;
    }

    const sender = account.actor.role === 'assistant' ? 'assistant' : 'doctor';
    const posted = await postMessage(supabase, thread.id, sender, account.actor.name ?? account.name_ar, text);
    if ('error' in posted) return NextResponse.json({ error: MSG_T.failed[locale] }, { status: 500 });

    await notifyPatient(supabase, thread, plainDoctorName(account.name_ar));
    return NextResponse.json({ success: true, thread_id: thread.id, message: posted.message }, { status: 201 });
  } catch (err) {
    console.error('[doctor/messages] start failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: MSG_T.failed[locale] }, { status: 500 });
  }
}
