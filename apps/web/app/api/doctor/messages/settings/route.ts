import { NextRequest, NextResponse } from 'next/server';
import { authenticateDoctorWorkspace, getDoctorServiceClient } from '@/lib/auth/doctor-account';
import { MSG_T, chatSettings, cleanChatDays, DEFAULT_CHAT, type Locale } from '@/lib/messages';

export const dynamic = 'force-dynamic';

/**
 * The doctor's chat settings (migration 091).
 * GET  → { enabled, days, can_edit, available }
 * PATCH {enabled?, days?} → doctor only; assistants can see but not change them.
 */

const T = {
  doctorOnly: { ar: 'الدكتور بس اللي يقدر يغيّر الإعدادات دي', en: 'Only the doctor can change these settings' },
  badDays: { ar: 'اختار عدد أيام من ١ لـ ٣٦٥', en: 'Pick a number of days from 1 to 365' },
  notReady: { ar: 'الإعدادات دي لسه مش متاحة', en: 'These settings are not available yet' },
} as const;

export async function GET(request: NextRequest) {
  const locale: Locale = request.nextUrl.searchParams.get('locale') === 'en' ? 'en' : 'ar';
  const account = await authenticateDoctorWorkspace(request);
  if (!account) return NextResponse.json({ error: MSG_T.unauthorized[locale] }, { status: 401 });
  if (!account.doctor_id) return NextResponse.json({ error: MSG_T.noProfile[locale] }, { status: 400 });

  const supabase = getDoctorServiceClient();
  const { error } = await supabase.from('doctors').select('chat_enabled').eq('id', account.doctor_id).maybeSingle();
  const settings = (await chatSettings(supabase, [account.doctor_id])).get(account.doctor_id) ?? DEFAULT_CHAT;
  return NextResponse.json({ ...settings, can_edit: account.actor.role === 'doctor', available: !error });
}

export async function PATCH(request: NextRequest) {
  let locale: Locale = 'ar';
  try {
    const body = (await request.json()) as { enabled?: unknown; days?: unknown; locale?: unknown };
    locale = body.locale === 'en' ? 'en' : 'ar';
    const account = await authenticateDoctorWorkspace(request);
    if (!account) return NextResponse.json({ error: MSG_T.unauthorized[locale] }, { status: 401 });
    if (!account.doctor_id) return NextResponse.json({ error: MSG_T.noProfile[locale] }, { status: 400 });
    if (account.actor.role !== 'doctor') return NextResponse.json({ error: T.doctorOnly[locale] }, { status: 403 });

    const update: { chat_enabled?: boolean; chat_days_after_visit?: number } = {};
    if (typeof body.enabled === 'boolean') update.chat_enabled = body.enabled;
    if (body.days !== undefined) {
      const days = cleanChatDays(body.days);
      if (days === null) return NextResponse.json({ error: T.badDays[locale] }, { status: 400 });
      update.chat_days_after_visit = days;
    }
    if (Object.keys(update).length === 0) return NextResponse.json({ error: T.badDays[locale] }, { status: 400 });

    const supabase = getDoctorServiceClient();
    const { error } = await supabase.from('doctors').update(update).eq('id', account.doctor_id);
    if (error) {
      console.error('[doctor/messages/settings] update failed:', error.message);
      return NextResponse.json({ error: /chat_/.test(error.message) ? T.notReady[locale] : MSG_T.failed[locale] }, { status: 500 });
    }
    const settings = (await chatSettings(supabase, [account.doctor_id])).get(account.doctor_id) ?? DEFAULT_CHAT;
    return NextResponse.json({ ...settings, can_edit: true, available: true });
  } catch (err) {
    console.error('[doctor/messages/settings] failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: MSG_T.failed[locale] }, { status: 500 });
  }
}
