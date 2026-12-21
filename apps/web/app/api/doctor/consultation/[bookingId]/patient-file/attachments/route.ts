import { NextRequest, NextResponse } from 'next/server';
import { getDoctorServiceClient } from '@/lib/auth/doctor-account';
import { CLINICAL_DOCUMENTS_BUCKET, SIGNED_URL_TTL } from '@/lib/clinical-documents/storage';
import { EXAM_FILE_MAX_BYTES, EXAM_FILE_TYPES, fileLooksLike } from '@/lib/doctor/exam-fields';
import { ATTACHMENT_PREFIX, actorName, visitContext } from '@/lib/doctor/patient-file';

export const dynamic = 'force-dynamic';

/**
 * Attachments in the doctor's file on this visit's patient (migration 092).
 *
 * POST   — multipart `file` (+ optional `title`): add one.
 * GET    ?id= — open it: redirects to a short-lived signed URL.
 * DELETE ?id= — remove it.
 *
 * Only the visit's own doctor, and only their own file on that patient. Files
 * live in the private clinical-documents bucket; the path never leaves the server.
 */

const T = {
  unauthorized: { ar: 'غير مصرح. يرجى تسجيل الدخول', en: 'Not signed in' },
  notFound: { ar: 'الكشف أو الملف غير موجود', en: 'Visit or file not found' },
  noFile: { ar: 'اختار ملف', en: 'Choose a file' },
  type: { ar: 'نوع الملف مش مدعوم. ارفع PDF أو صورة (JPG / PNG / WebP)', en: 'Unsupported file. Upload a PDF or an image (JPG / PNG / WebP)' },
  size: { ar: 'الملف أكبر من ١٠ ميجا', en: 'The file is larger than 10 MB' },
  failed: { ar: 'حدث خطأ غير متوقع', en: 'Something went wrong, please try again' },
} as const;

type Locale = 'ar' | 'en';
type Params = { params: Promise<{ bookingId: string }> };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function findAttachment(doctorId: string, patientId: string, id: string | null) {
  if (!id || !UUID_RE.test(id)) return null;
  const { data } = await getDoctorServiceClient()
    .from('doctor_patient_attachments')
    .select('id, storage_path')
    .eq('id', id)
    .eq('doctor_id', doctorId)
    .eq('patient_id', patientId)
    .maybeSingle();
  return data as { id: string; storage_path: string } | null;
}

export async function POST(request: NextRequest, { params }: Params) {
  const locale: Locale = request.nextUrl.searchParams.get('locale') === 'en' ? 'en' : 'ar';
  try {
    const { bookingId } = await params;
    const { account, booking } = await visitContext(request, bookingId);
    if (!account) return NextResponse.json({ error: T.unauthorized[locale] }, { status: 401 });
    if (!booking) return NextResponse.json({ error: T.notFound[locale] }, { status: 404 });

    const form = await request.formData();
    const file = form.get('file');
    if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: T.noFile[locale] }, { status: 400 });
    const ext = EXAM_FILE_TYPES[file.type];
    if (!ext) return NextResponse.json({ error: T.type[locale] }, { status: 400 });
    if (file.size > EXAM_FILE_MAX_BYTES) return NextResponse.json({ error: T.size[locale] }, { status: 400 });
    const bytes = Buffer.from(await file.arrayBuffer());
    if (!fileLooksLike(ext, bytes)) return NextResponse.json({ error: T.type[locale] }, { status: 400 });

    const rawTitle = form.get('title');
    const title = typeof rawTitle === 'string' ? rawTitle.replace(/\s+/g, ' ').trim().slice(0, 120) || null : null;
    const doctorId = account.doctor_id as string;
    const supabase = getDoctorServiceClient();
    const path = `${ATTACHMENT_PREFIX}/${doctorId}/${booking.patient_id}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from(CLINICAL_DOCUMENTS_BUCKET)
      .upload(path, bytes, { contentType: file.type, upsert: false });
    if (uploadError) throw new Error(uploadError.message);

    const { data, error } = await supabase
      .from('doctor_patient_attachments')
      .insert({
        doctor_id: doctorId,
        patient_id: booking.patient_id,
        booking_id: booking.id,
        storage_path: path,
        file_name: file.name.replace(/[\u0000-\u001f\\/]/g, '').slice(0, 120) || `file.${ext}`,
        mime_type: file.type,
        size_bytes: file.size,
        title,
        uploaded_by_name: actorName(account),
      })
      .select('id, file_name, mime_type, size_bytes, title, uploaded_by_name, created_at')
      .single();
    if (error) {
      await supabase.storage.from(CLINICAL_DOCUMENTS_BUCKET).remove([path]);
      throw new Error(error.message);
    }
    return NextResponse.json({ success: true, attachment: data }, { status: 201 });
  } catch (err) {
    console.error('[doctor/patient-file] upload failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: T.failed[locale] }, { status: 500 });
  }
}

export async function GET(request: NextRequest, { params }: Params) {
  const locale: Locale = request.nextUrl.searchParams.get('locale') === 'en' ? 'en' : 'ar';
  try {
    const { bookingId } = await params;
    const { account, booking } = await visitContext(request, bookingId);
    if (!account) return NextResponse.json({ error: T.unauthorized[locale] }, { status: 401 });
    if (!booking) return NextResponse.json({ error: T.notFound[locale] }, { status: 404 });
    const doctorId = account.doctor_id as string;
    const row = await findAttachment(doctorId, booking.patient_id, request.nextUrl.searchParams.get('id'));
    if (!row || !row.storage_path.startsWith(`${ATTACHMENT_PREFIX}/${doctorId}/`)) {
      return NextResponse.json({ error: T.notFound[locale] }, { status: 404 });
    }
    const { data, error } = await getDoctorServiceClient()
      .storage.from(CLINICAL_DOCUMENTS_BUCKET)
      .createSignedUrl(row.storage_path, SIGNED_URL_TTL);
    if (error || !data?.signedUrl) throw new Error(error?.message ?? 'no signed url');
    return NextResponse.redirect(data.signedUrl, { status: 302, headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    console.error('[doctor/patient-file] open failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: T.failed[locale] }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: Params) {
  const locale: Locale = request.nextUrl.searchParams.get('locale') === 'en' ? 'en' : 'ar';
  try {
    const { bookingId } = await params;
    const { account, booking } = await visitContext(request, bookingId);
    if (!account) return NextResponse.json({ error: T.unauthorized[locale] }, { status: 401 });
    if (!booking) return NextResponse.json({ error: T.notFound[locale] }, { status: 404 });
    const row = await findAttachment(account.doctor_id as string, booking.patient_id, request.nextUrl.searchParams.get('id'));
    if (!row) return NextResponse.json({ error: T.notFound[locale] }, { status: 404 });

    const supabase = getDoctorServiceClient();
    const { error } = await supabase.from('doctor_patient_attachments').delete().eq('id', row.id);
    if (error) throw new Error(error.message);
    const { error: removeError } = await supabase.storage.from(CLINICAL_DOCUMENTS_BUCKET).remove([row.storage_path]);
    if (removeError) console.error('[doctor/patient-file] stored file not removed:', removeError.message);
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[doctor/patient-file] delete failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: T.failed[locale] }, { status: 500 });
  }
}
