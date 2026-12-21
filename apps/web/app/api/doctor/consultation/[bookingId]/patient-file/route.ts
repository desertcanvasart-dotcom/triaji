import { NextRequest, NextResponse } from 'next/server';
import { getDoctorServiceClient } from '@/lib/auth/doctor-account';
import {
  BLOOD_TYPES,
  MAX_NOTES_LENGTH,
  actorName,
  cleanList,
  cleanNationalId,
  visitContext,
} from '@/lib/doctor/patient-file';

export const dynamic = 'force-dynamic';

/**
 * GET /api/doctor/consultation/[bookingId]/patient-file — the doctor's own
 *     file on this visit's patient (migration 092), what the patient entered
 *     themself (read only), and the file's attachments.
 * PUT — save the doctor's file: { blood_type, national_id, allergies[],
 *     chronic_conditions[], notes }. Every key is optional; a key left out
 *     keeps its value. The patient's own entries are never touched.
 * Only the visit's own doctor.
 */

const T = {
  unauthorized: { ar: 'غير مصرح. يرجى تسجيل الدخول', en: 'Not signed in' },
  notFound: { ar: 'الكشف غير موجود', en: 'Visit not found' },
  blood: { ar: 'فصيلة الدم مش صحيحة', en: 'Blood type is not valid' },
  nid: { ar: 'الرقم القومي لازم يكون ١٤ رقم', en: 'The national ID must be 14 digits' },
  list: { ar: 'القائمة مش صحيحة', en: 'The list is not valid' },
  notes: { ar: 'الملاحظة طويلة قوي', en: 'The note is too long' },
  failed: { ar: 'حدث خطأ غير متوقع', en: 'Something went wrong, please try again' },
} as const;

type Locale = 'ar' | 'en';
type Params = { params: Promise<{ bookingId: string }> };

const FILE_COLUMNS = 'blood_type, national_id, allergies, chronic_conditions, notes, updated_by_name, updated_at';

async function patientOwn(patientId: string, locale: Locale) {
  const supabase = getDoctorServiceClient();
  const { data: profile } = await supabase
    .from('patient_profiles')
    .select('id, known_allergies, chronic_conditions')
    .eq('patient_id', patientId)
    .maybeSingle();
  if (!profile) return { allergies: [] as string[], chronic_conditions: [] as string[] };
  const [allergyRes, conditionRes] = await Promise.all([
    supabase.from('patient_allergies').select('notes_ar, allergy_options(name_ar, name_en)').eq('patient_profile_id', profile.id),
    supabase
      .from('patient_chronic_conditions')
      .select('notes_ar, chronic_condition_options(name_ar, name_en)')
      .eq('patient_profile_id', profile.id),
  ]);
  const label = (row: Record<string, unknown>, key: string) => {
    const opt = row[key] as { name_ar?: string; name_en?: string } | { name_ar?: string; name_en?: string }[] | null;
    const o = Array.isArray(opt) ? opt[0] : opt;
    const name = (locale === 'en' ? o?.name_en : o?.name_ar) ?? o?.name_ar ?? '';
    const note = typeof row['notes_ar'] === 'string' && row['notes_ar'] ? ` (${row['notes_ar']})` : '';
    return name ? `${name}${note}` : '';
  };
  const allergies = ((allergyRes.data ?? []) as Record<string, unknown>[]).map((r) => label(r, 'allergy_options'));
  if (typeof profile.known_allergies === 'string' && profile.known_allergies.trim()) allergies.push(profile.known_allergies.trim());
  const conditions = ((conditionRes.data ?? []) as Record<string, unknown>[]).map((r) => label(r, 'chronic_condition_options'));
  for (const c of (profile.chronic_conditions as string[] | null) ?? []) if (c && !conditions.includes(c)) conditions.push(c);
  return { allergies: allergies.filter(Boolean), chronic_conditions: conditions.filter(Boolean) };
}

export async function GET(request: NextRequest, { params }: Params) {
  const locale: Locale = request.nextUrl.searchParams.get('locale') === 'en' ? 'en' : 'ar';
  try {
    const { bookingId } = await params;
    const { account, booking } = await visitContext(request, bookingId);
    if (!account) return NextResponse.json({ error: T.unauthorized[locale] }, { status: 401 });
    if (!booking) return NextResponse.json({ error: T.notFound[locale] }, { status: 404 });

    const supabase = getDoctorServiceClient();
    const [fileRes, attachRes, own] = await Promise.all([
      supabase
        .from('doctor_patient_files')
        .select(FILE_COLUMNS)
        .eq('doctor_id', account.doctor_id as string)
        .eq('patient_id', booking.patient_id)
        .maybeSingle(),
      supabase
        .from('doctor_patient_attachments')
        .select('id, file_name, mime_type, size_bytes, title, uploaded_by_name, created_at')
        .eq('doctor_id', account.doctor_id as string)
        .eq('patient_id', booking.patient_id)
        .order('created_at', { ascending: false })
        .limit(100),
      patientOwn(booking.patient_id, locale),
    ]);
    if (fileRes.error) throw new Error(fileRes.error.message);
    if (attachRes.error) throw new Error(attachRes.error.message);

    return NextResponse.json({
      file: fileRes.data ?? null,
      patient_own: own,
      attachments: attachRes.data ?? [],
    });
  } catch (err) {
    console.error('[doctor/patient-file] load failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: T.failed[locale] }, { status: 500 });
  }
}

export async function PUT(request: NextRequest, { params }: Params) {
  const locale: Locale = request.nextUrl.searchParams.get('locale') === 'en' ? 'en' : 'ar';
  try {
    const { bookingId } = await params;
    const { account, booking } = await visitContext(request, bookingId);
    if (!account) return NextResponse.json({ error: T.unauthorized[locale] }, { status: 401 });
    if (!booking) return NextResponse.json({ error: T.notFound[locale] }, { status: 404 });

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const patch: Record<string, unknown> = {};

    if ('blood_type' in body) {
      const b = body['blood_type'];
      if (b === null || b === '') patch['blood_type'] = null;
      else if (typeof b === 'string' && (BLOOD_TYPES as readonly string[]).includes(b)) patch['blood_type'] = b;
      else return NextResponse.json({ error: T.blood[locale] }, { status: 400 });
    }
    if ('national_id' in body) {
      const n = cleanNationalId(body['national_id']);
      if (n === undefined) return NextResponse.json({ error: T.nid[locale] }, { status: 400 });
      patch['national_id'] = n;
    }
    for (const key of ['allergies', 'chronic_conditions'] as const) {
      if (!(key in body)) continue;
      const list = cleanList(body[key]);
      if (!list) return NextResponse.json({ error: T.list[locale] }, { status: 400 });
      patch[key] = list;
    }
    if ('notes' in body) {
      const n = body['notes'];
      if (n !== null && typeof n !== 'string') return NextResponse.json({ error: T.notes[locale] }, { status: 400 });
      const text = typeof n === 'string' ? n.trim() : '';
      if (text.length > MAX_NOTES_LENGTH) return NextResponse.json({ error: T.notes[locale] }, { status: 400 });
      patch['notes'] = text || null;
    }

    const { data, error } = await getDoctorServiceClient()
      .from('doctor_patient_files')
      .upsert(
        {
          doctor_id: account.doctor_id,
          patient_id: booking.patient_id,
          ...patch,
          updated_by_name: actorName(account),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'doctor_id,patient_id' }
      )
      .select(FILE_COLUMNS)
      .single();
    if (error) throw new Error(error.message);
    return NextResponse.json({ success: true, file: data });
  } catch (err) {
    console.error('[doctor/patient-file] save failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: T.failed[locale] }, { status: 500 });
  }
}
