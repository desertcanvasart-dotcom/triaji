import { NextRequest, NextResponse } from 'next/server';
import { authenticateDoctorWorkspace, getDoctorServiceClient } from '@/lib/auth/doctor-account';
import {
  MSG_T,
  PAGE,
  isUuid,
  notifyPatient,
  parseBody,
  plainDoctorName,
  postMessage,
  type Locale,
  type MessageRow,
  type ThreadRow,
} from '@/lib/messages';

export const dynamic = 'force-dynamic';

/**
 * One conversation, seen from the doctor's practice.
 *
 * GET   — the latest messages (`?after=<iso>` → only newer ones); marks it read.
 * POST  {body}   — reply.
 * PATCH {status: 'open'|'closed'} — close or reopen (closed: the patient can read, not reply).
 */

type Ctx = { params: Promise<{ id: string }> };

async function ownThread(request: NextRequest, id: string) {
  const account = await authenticateDoctorWorkspace(request);
  if (!account?.doctor_id) return { account, thread: null };
  if (!isUuid(id)) return { account, thread: null };
  const supabase = getDoctorServiceClient();
  const { data } = await supabase
    .from('doctor_patient_threads')
    .select('*')
    .eq('id', id)
    .eq('doctor_id', account.doctor_id)
    .maybeSingle();
  return { account, thread: (data as ThreadRow | null) ?? null };
}

export async function GET(request: NextRequest, { params }: Ctx) {
  const locale: Locale = request.nextUrl.searchParams.get('locale') === 'en' ? 'en' : 'ar';
  const { id } = await params;
  const { account, thread } = await ownThread(request, id);
  if (!account) return NextResponse.json({ error: MSG_T.unauthorized[locale] }, { status: 401 });
  if (!thread) return NextResponse.json({ error: MSG_T.notFound[locale] }, { status: 404 });

  const supabase = getDoctorServiceClient();
  const after = request.nextUrl.searchParams.get('after');
  let query = supabase
    .from('doctor_patient_messages')
    .select('id, thread_id, sender, sender_name, body, created_at')
    .eq('thread_id', thread.id)
    .order('created_at', { ascending: false })
    .limit(PAGE);
  if (after && !Number.isNaN(Date.parse(after))) query = query.gt('created_at', after);
  const { data, error } = await query;
  if (error) return NextResponse.json({ error: MSG_T.failed[locale] }, { status: 500 });

  if (thread.doctor_unread > 0 || !thread.doctor_read_at || (thread.last_message_at && thread.doctor_read_at < thread.last_message_at)) {
    await supabase
      .from('doctor_patient_threads')
      .update({ doctor_unread: 0, doctor_read_at: new Date().toISOString() })
      .eq('id', thread.id);
  }

  return NextResponse.json({
    thread: {
      id: thread.id,
      patient_name: thread.patient_name,
      patient_phone: `${thread.patient_phone.slice(0, 3)}****${thread.patient_phone.slice(-4)}`,
      patient_id: thread.patient_id,
      status: thread.status,
      patient_read_at: thread.patient_read_at,
    },
    messages: ((data ?? []) as MessageRow[]).reverse(),
  });
}

export async function POST(request: NextRequest, { params }: Ctx) {
  let locale: Locale = 'ar';
  try {
    const body = (await request.json()) as { body?: unknown; locale?: unknown };
    locale = body.locale === 'en' ? 'en' : 'ar';
    const { id } = await params;
    const { account, thread } = await ownThread(request, id);
    if (!account) return NextResponse.json({ error: MSG_T.unauthorized[locale] }, { status: 401 });
    if (!thread) return NextResponse.json({ error: MSG_T.notFound[locale] }, { status: 404 });

    const text = parseBody(body.body);
    if (!text) return NextResponse.json({ error: MSG_T.body[locale] }, { status: 400 });

    const supabase = getDoctorServiceClient();
    const sender = account.actor.role === 'assistant' ? 'assistant' : 'doctor';
    const posted = await postMessage(supabase, thread.id, sender, account.actor.name ?? account.name_ar, text);
    if ('error' in posted) {
      return NextResponse.json({ error: MSG_T.failed[locale] }, { status: posted.error === 'not_found' ? 404 : 500 });
    }
    await notifyPatient(supabase, thread, plainDoctorName(account.name_ar));
    return NextResponse.json({ success: true, message: posted.message }, { status: 201 });
  } catch (err) {
    console.error('[doctor/messages] reply failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: MSG_T.failed[locale] }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, { params }: Ctx) {
  let locale: Locale = 'ar';
  try {
    const body = (await request.json()) as { status?: unknown; locale?: unknown };
    locale = body.locale === 'en' ? 'en' : 'ar';
    const { id } = await params;
    const { account, thread } = await ownThread(request, id);
    if (!account) return NextResponse.json({ error: MSG_T.unauthorized[locale] }, { status: 401 });
    if (!thread) return NextResponse.json({ error: MSG_T.notFound[locale] }, { status: 404 });
    if (body.status !== 'open' && body.status !== 'closed') {
      return NextResponse.json({ error: MSG_T.failed[locale] }, { status: 400 });
    }
    const { error } = await getDoctorServiceClient()
      .from('doctor_patient_threads')
      .update({ status: body.status })
      .eq('id', thread.id);
    if (error) throw new Error(error.message);
    return NextResponse.json({ success: true, status: body.status });
  } catch (err) {
    console.error('[doctor/messages] status failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: MSG_T.failed[locale] }, { status: 500 });
  }
}
