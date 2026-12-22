import { NextRequest, NextResponse } from 'next/server';
import { authenticateDoctorWorkspace, getDoctorServiceClient } from '@/lib/auth/doctor-account';
import { DESK_KINDS, isChoiceKind, isDeskKind, MAX_CHOICE_LENGTH } from '@/lib/doctor/choices/kinds';

export const dynamic = 'force-dynamic';

/**
 * The doctor's own ready choices (migration 098), offered before the lists
 * that ship with the app.
 *
 * GET    — all of them.
 * POST   — { kind, ar?, en? }: add one, or fill in the missing language of one
 *          already saved.
 * DELETE — ?id=
 * Assistants see, add and remove only the front-desk lists.
 */

const MAX_CHOICES = 900;

const T = {
  unauthorized: { ar: 'غير مصرح. يرجى تسجيل الدخول', en: 'Not signed in' },
  noProfile: { ar: 'حسابك لسه مش مربوط بملف طبيب', en: 'Your account is not linked to a doctor profile yet' },
  invalid: { ar: 'الاختيار ده مش صالح للحفظ', en: 'This choice cannot be saved' },
  limit: { ar: `الحد الأقصى ${MAX_CHOICES} اختيار`, en: `You can save up to ${MAX_CHOICES} choices` },
  failed: { ar: 'حدث خطأ غير متوقع', en: 'Something went wrong, please try again' },
} as const;

/** The table is missing until migration 098 is applied. */
const missingTable = (error: { code?: string; message?: string } | null) =>
  !!error && (error.code === '42P01' || error.code === 'PGRST205');

const localeOf = (v: unknown): 'ar' | 'en' => (v === 'en' ? 'en' : 'ar');
const same = (a: string | null, b: string | null) => (a ?? '').toLowerCase() === (b ?? '').toLowerCase();

interface Row {
  id: string;
  kind: string;
  text_ar: string | null;
  text_en: string | null;
}
const toChoice = (r: Row) => ({ id: r.id, kind: r.kind, ar: r.text_ar ?? '', en: r.text_en ?? '' });

export async function GET(request: NextRequest) {
  const locale = localeOf(request.nextUrl.searchParams.get('locale'));
  const account = await authenticateDoctorWorkspace(request);
  if (!account) return NextResponse.json({ error: T.unauthorized[locale] }, { status: 401 });
  if (!account.doctor_id) return NextResponse.json({ choices: [], available: false });

  let query = getDoctorServiceClient()
    .from('doctor_choices')
    .select('id, kind, text_ar, text_en')
    .eq('doctor_id', account.doctor_id);
  if (account.actor.role !== 'doctor') query = query.in('kind', [...DESK_KINDS]);
  const { data, error } = await query.order('created_at', { ascending: false }).limit(MAX_CHOICES);
  if (error) {
    if (missingTable(error)) return NextResponse.json({ choices: [], available: false });
    console.error('[choices] list failed:', error.message);
    return NextResponse.json({ error: T.failed[locale] }, { status: 500 });
  }
  return NextResponse.json({ choices: ((data ?? []) as Row[]).map(toChoice), available: true });
}

export async function POST(request: NextRequest) {
  let locale: 'ar' | 'en' = 'ar';
  try {
    const body = (await request.json()) as Record<string, unknown>;
    locale = localeOf(body.locale);
    const account = await authenticateDoctorWorkspace(request);
    if (!account) return NextResponse.json({ error: T.unauthorized[locale] }, { status: 401 });
    if (!account.doctor_id) return NextResponse.json({ error: T.noProfile[locale] }, { status: 400 });

    const kind = typeof body.kind === 'string' ? body.kind : '';
    const text = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '') || null;
    const ar = text(body.ar);
    const en = text(body.en);
    if (!isChoiceKind(kind) || (!ar && !en) || (ar?.length ?? 0) > MAX_CHOICE_LENGTH || (en?.length ?? 0) > MAX_CHOICE_LENGTH) {
      return NextResponse.json({ error: T.invalid[locale] }, { status: 400 });
    }
    if (account.actor.role !== 'doctor' && !isDeskKind(kind)) {
      return NextResponse.json({ error: T.unauthorized[locale] }, { status: 403 });
    }

    const supabase = getDoctorServiceClient();
    const { data, error: listError } = await supabase
      .from('doctor_choices')
      .select('id, kind, text_ar, text_en')
      .eq('doctor_id', account.doctor_id);
    if (listError) {
      if (missingTable(listError)) return NextResponse.json({ saved: false, available: false });
      throw new Error(listError.message);
    }
    const rows = (data ?? []) as Row[];
    const mine = rows.filter((r) => r.kind === kind);

    const exact = mine.find((r) => same(r.text_ar, ar) && same(r.text_en, en));
    if (exact) return NextResponse.json({ saved: true, choice: toChoice(exact) });

    // Saved earlier in one language only: add the other rather than a second row.
    const half = mine.find((r) => (ar && en ? (same(r.text_ar, ar) && !r.text_en) || (same(r.text_en, en) && !r.text_ar) : false));
    if (half) {
      const { data: updated, error } = await supabase
        .from('doctor_choices')
        .update({ text_ar: ar, text_en: en })
        .eq('id', half.id)
        .eq('doctor_id', account.doctor_id)
        .select('id, kind, text_ar, text_en')
        .single();
      if (error) throw new Error(error.message);
      return NextResponse.json({ saved: true, choice: toChoice(updated as Row) });
    }

    if (rows.length >= MAX_CHOICES) return NextResponse.json({ error: T.limit[locale] }, { status: 400 });

    const { data: created, error } = await supabase
      .from('doctor_choices')
      .insert({ doctor_id: account.doctor_id, kind, text_ar: ar, text_en: en })
      .select('id, kind, text_ar, text_en')
      .single();
    if (error) throw new Error(error.message);
    return NextResponse.json({ saved: true, choice: toChoice(created as Row) }, { status: 201 });
  } catch (err) {
    console.error('[choices] save failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: T.failed[locale] }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const locale = localeOf(request.nextUrl.searchParams.get('locale'));
  const account = await authenticateDoctorWorkspace(request);
  if (!account) return NextResponse.json({ error: T.unauthorized[locale] }, { status: 401 });
  const id = request.nextUrl.searchParams.get('id') ?? '';
  if (!account.doctor_id || !/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: T.invalid[locale] }, { status: 400 });

  let query = getDoctorServiceClient().from('doctor_choices').delete().eq('id', id).eq('doctor_id', account.doctor_id);
  if (account.actor.role !== 'doctor') query = query.in('kind', [...DESK_KINDS]);
  const { error } = await query;
  if (error) {
    console.error('[choices] delete failed:', error.message);
    return NextResponse.json({ error: T.failed[locale] }, { status: 500 });
  }
  return NextResponse.json({ deleted: true });
}
