import { NextRequest, NextResponse } from 'next/server';
import { getDoctorServiceClient } from '@/lib/auth/doctor-account';
import { visitContext } from '@/lib/doctor/patient-file';
import type { Patient } from '@/lib/doctor/quick-assessment/input';
import { entered, visitDraft } from '@/lib/doctor/quick-assessment/visit';

export const dynamic = 'force-dynamic';

/**
 * GET /api/doctor/consultation/[bookingId]/assessments — the quick assessments
 * (migration 099) saved for this visit, with a draft for its summary, and the
 * patient's earlier ones with this doctor. Only the visit's own doctor: an
 * assistant cannot pass visitContext.
 */

const T = {
  unauthorized: { ar: 'غير مصرح. يرجى تسجيل الدخول', en: 'Not signed in' },
  notFound: { ar: 'الكشف غير موجود', en: 'Visit not found' },
  failed: { ar: 'تعذر تحميل التقييم السريع', en: 'Could not load the quick assessment' },
} as const;

const MAX_VISITS = 100;
const MAX_EARLIER = 20;

interface Visit {
  id: string;
  booking_id: string | null;
  patient_name_ar: string | null;
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ bookingId: string }> }) {
  const locale = request.nextUrl.searchParams.get('locale') === 'en' ? 'en' : 'ar';
  try {
    const { bookingId } = await params;
    const { account, booking } = await visitContext(request, bookingId);
    if (!account) return NextResponse.json({ error: T.unauthorized[locale] }, { status: 401 });
    if (!booking) return NextResponse.json({ error: T.notFound[locale] }, { status: 404 });
    const doctorId = account.doctor_id as string;
    const supabase = getDoctorServiceClient();

    // A walk-in only gets its patient once the exam is opened, so the
    // patient's queue entries are found by their mobile number too.
    const { data: patient } = await supabase.from('patients').select('phone_number').eq('id', booking.patient_id).maybeSingle();
    const phone = (patient?.phone_number as string | null | undefined) ?? null;
    const visits = (column: string, value: string) =>
      supabase
        .from('clinic_queue')
        .select('id, booking_id, patient_name_ar')
        .eq('doctor_id', doctorId)
        .eq(column, value)
        .order('arrived_at', { ascending: false })
        .limit(MAX_VISITS);
    const found = await Promise.all([
      visits('booking_id', booking.id),
      visits('patient_id', booking.patient_id),
      ...(phone ? [visits('patient_phone', phone)] : []),
    ]);
    const byId = new Map<string, Visit>();
    for (const { data, error } of found) {
      if (error) throw new Error(error.message);
      for (const v of (data ?? []) as Visit[]) byId.set(v.id, v);
    }
    if (byId.size === 0) return NextResponse.json({ current: [], earlier: [] });

    const { data: rows, error } = await supabase
      .from('quick_assessments')
      .select('id, queue_id, input, result, assessed_at, created_by_role')
      .eq('doctor_id', doctorId)
      .in('queue_id', [...byId.keys()])
      .order('assessed_at', { ascending: false });
    if (error) throw new Error(error.message);

    const all = (rows ?? []).map((r) => {
      const visit = byId.get(r.queue_id as string);
      const input = r.input as Patient;
      const here = visit?.booking_id === booking.id;
      return {
        here,
        id: r.id as string,
        assessed_at: r.assessed_at as string,
        by_role: r.created_by_role as string,
        patient_name: visit?.patient_name_ar ?? null,
        entered: entered(input, locale),
        result: r.result as Record<string, unknown>,
        draft: here ? visitDraft(input) : null,
      };
    });
    return NextResponse.json({
      current: all.filter((a) => a.here),
      earlier: all.filter((a) => !a.here).slice(0, MAX_EARLIER),
    });
  } catch (err) {
    console.error('[doctor/assessments] load failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: T.failed[locale] }, { status: 500 });
  }
}
