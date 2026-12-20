import { NextRequest, NextResponse } from 'next/server';
import { authenticateDoctorAccount, getDoctorServiceClient } from '@/lib/auth/doctor-account';
import { CLINICAL_DOCUMENTS_BUCKET, SIGNED_URL_TTL } from '@/lib/clinical-documents/storage';
import {
  EXAM_FILE_MAX_BYTES,
  EXAM_FILE_TYPES,
  parseFileValue,
  publicFileValue,
} from '@/lib/doctor/exam-fields';

export const dynamic = 'force-dynamic';

/**
 * The file attached to one custom exam field on one visit (migration 084).
 *
 * POST   — multipart `file`: attach (replacing any earlier file).
 * GET    — open it: redirects to a short-lived signed URL.
 * DELETE — remove it.
 *
 * Doctor only, and only for their own visit and their own field. Files live in
 * the private clinical-documents bucket; the storage path never leaves the server.
 */

const T = {
  unauthorized: { ar: 'غير مصرح. يرجى تسجيل الدخول', en: 'Not signed in' },
  notFound: { ar: 'الحقل أو الكشف غير موجود', en: 'Field or visit not found' },
  noFile: { ar: 'اختار ملف', en: 'Choose a file' },
  type: { ar: 'نوع الملف مش مدعوم. ارفع PDF أو صورة (JPG / PNG / WebP)', en: 'Unsupported file. Upload a PDF or an image (JPG / PNG / WebP)' },
  size: { ar: 'الملف أكبر من ١٠ ميجا', en: 'The file is larger than 10 MB' },
  empty: { ar: 'مفيش ملف مرفوع هنا', en: 'No file is attached here' },
  failed: { ar: 'حدث خطأ غير متوقع', en: 'Something went wrong, please try again' },
} as const;

type Locale = 'ar' | 'en';
type Params = { params: Promise<{ bookingId: string; fieldId: string }> };

/** The signed-in doctor, if this visit and this file field are both theirs. */
async function context(request: NextRequest, bookingId: string, fieldId: string) {
  const account = await authenticateDoctorAccount(request, { requireVerified: true });
  if (!account || !account.doctor_id) return { account: null, ok: false as const };
  const supabase = getDoctorServiceClient();
  const [{ data: booking }, { data: field }] = await Promise.all([
    supabase.from('bookings').select('id').eq('id', bookingId).eq('doctor_id', account.doctor_id).maybeSingle(),
    supabase
      .from('doctor_exam_fields')
      .select('id, field_type')
      .eq('id', fieldId)
      .eq('doctor_account_id', account.id)
      .maybeSingle(),
  ]);
  return { account, ok: !!booking && field?.field_type === 'file' };
}

async function storedValue(bookingId: string, fieldId: string) {
  const { data } = await getDoctorServiceClient()
    .from('exam_field_values')
    .select('value')
    .eq('booking_id', bookingId)
    .eq('field_id', fieldId)
    .maybeSingle();
  return parseFileValue(data?.value as string | undefined);
}

export async function POST(request: NextRequest, { params }: Params) {
  const locale: Locale = request.nextUrl.searchParams.get('locale') === 'en' ? 'en' : 'ar';
  try {
    const { bookingId, fieldId } = await params;
    const { account, ok } = await context(request, bookingId, fieldId);
    if (!account) return NextResponse.json({ error: T.unauthorized[locale] }, { status: 401 });
    if (!ok) return NextResponse.json({ error: T.notFound[locale] }, { status: 404 });

    const form = await request.formData();
    const file = form.get('file');
    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json({ error: T.noFile[locale] }, { status: 400 });
    }
    const ext = EXAM_FILE_TYPES[file.type];
    if (!ext) return NextResponse.json({ error: T.type[locale] }, { status: 400 });
    if (file.size > EXAM_FILE_MAX_BYTES) return NextResponse.json({ error: T.size[locale] }, { status: 400 });

    const bytes = Buffer.from(await file.arrayBuffer());
    // The declared type is the browser's word; check the content really is one.
    if (!looksLike(ext, bytes)) return NextResponse.json({ error: T.type[locale] }, { status: 400 });

    const supabase = getDoctorServiceClient();
    const previous = await storedValue(bookingId, fieldId);
    const path = `exam-files/${account.id}/${bookingId}/${fieldId}-${Date.now()}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from(CLINICAL_DOCUMENTS_BUCKET)
      .upload(path, bytes, { contentType: file.type, upsert: false });
    if (uploadError) throw new Error(uploadError.message);

    const value = JSON.stringify({
      path,
      name: file.name.replace(/[\u0000-\u001f\\/]/g, '').slice(0, 120) || `file.${ext}`,
      mime: file.type,
      size: file.size,
    });
    const { error } = await supabase.from('exam_field_values').upsert(
      { booking_id: bookingId, field_id: fieldId, doctor_account_id: account.id, value, updated_at: new Date().toISOString() },
      { onConflict: 'booking_id,field_id' }
    );
    if (error) {
      await supabase.storage.from(CLINICAL_DOCUMENTS_BUCKET).remove([path]);
      throw new Error(error.message);
    }
    if (previous) await supabase.storage.from(CLINICAL_DOCUMENTS_BUCKET).remove([previous.path]);

    return NextResponse.json({ success: true, value: publicFileValue(value) });
  } catch (err) {
    console.error('[exam-field file] upload failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: T.failed[locale] }, { status: 500 });
  }
}

export async function GET(request: NextRequest, { params }: Params) {
  const locale: Locale = request.nextUrl.searchParams.get('locale') === 'en' ? 'en' : 'ar';
  try {
    const { bookingId, fieldId } = await params;
    const { account, ok } = await context(request, bookingId, fieldId);
    if (!account) return NextResponse.json({ error: T.unauthorized[locale] }, { status: 401 });
    if (!ok) return NextResponse.json({ error: T.notFound[locale] }, { status: 404 });

    const file = await storedValue(bookingId, fieldId);
    // A value written for another doctor's folder is never served.
    if (!file || !file.path.startsWith(`exam-files/${account.id}/${bookingId}/`)) {
      return NextResponse.json({ error: T.empty[locale] }, { status: 404 });
    }
    const { data, error } = await getDoctorServiceClient()
      .storage.from(CLINICAL_DOCUMENTS_BUCKET)
      .createSignedUrl(file.path, SIGNED_URL_TTL);
    if (error || !data?.signedUrl) throw new Error(error?.message ?? 'no signed url');

    return NextResponse.redirect(data.signedUrl, { status: 302, headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    console.error('[exam-field file] open failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: T.failed[locale] }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: Params) {
  const locale: Locale = request.nextUrl.searchParams.get('locale') === 'en' ? 'en' : 'ar';
  try {
    const { bookingId, fieldId } = await params;
    const { account, ok } = await context(request, bookingId, fieldId);
    if (!account) return NextResponse.json({ error: T.unauthorized[locale] }, { status: 401 });
    if (!ok) return NextResponse.json({ error: T.notFound[locale] }, { status: 404 });

    const supabase = getDoctorServiceClient();
    const file = await storedValue(bookingId, fieldId);
    const { error } = await supabase.from('exam_field_values').delete().eq('booking_id', bookingId).eq('field_id', fieldId);
    if (error) throw new Error(error.message);
    if (file && file.path.startsWith(`exam-files/${account.id}/`)) {
      await supabase.storage.from(CLINICAL_DOCUMENTS_BUCKET).remove([file.path]);
    }
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[exam-field file] delete failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: T.failed[locale] }, { status: 500 });
  }
}

/** First bytes of the file match what its type claims. */
function looksLike(ext: string, b: Buffer): boolean {
  if (ext === 'pdf') return b.subarray(0, 5).toString('latin1') === '%PDF-';
  if (ext === 'jpg') return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  if (ext === 'png') return b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (ext === 'webp') return b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP';
  return false;
}
