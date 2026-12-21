import { NextRequest, NextResponse } from 'next/server';
import { authenticateDoctorAccount, getDoctorServiceClient } from '@/lib/auth/doctor-account';

export const dynamic = 'force-dynamic';

/**
 * PATCH /api/doctor/availability/capacity — { patients_per_slot: 1..5 }
 * (migration 093). How many patients can book the same slot. Doctor only.
 *
 * Slots already marked full are re-checked against the new number, so raising
 * it opens them again and lowering it closes slots that already hold enough.
 * Bookings already made are never touched.
 */

const T = {
  unauthorized: { ar: 'غير مصرح. يرجى تسجيل الدخول', en: 'Not signed in' },
  invalid: { ar: 'اختار رقم من ١ لـ ٥', en: 'Choose a number from 1 to 5' },
  failed: { ar: 'حدث خطأ غير متوقع', en: 'Something went wrong, please try again' },
} as const;

export async function PATCH(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const locale = body['locale'] === 'en' ? 'en' : 'ar';
  try {
    const account = await authenticateDoctorAccount(request, { requireVerified: true });
    if (!account || !account.doctor_id) return NextResponse.json({ error: T.unauthorized[locale] }, { status: 401 });

    const n = body['patients_per_slot'];
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > 5) {
      return NextResponse.json({ error: T.invalid[locale] }, { status: 400 });
    }

    const supabase = getDoctorServiceClient();
    const doctorId = account.doctor_id;
    const { error } = await supabase.from('doctors').update({ patients_per_slot: n }).eq('id', doctorId);
    if (error) throw new Error(error.message);

    // Re-mark future slots: full = holds at least n live bookings.
    const nowIso = new Date().toISOString();
    const { data: slots, error: slotsError } = await supabase
      .from('doctor_availability')
      .select('id, is_booked')
      .eq('doctor_id', doctorId)
      .gte('slot_datetime', nowIso)
      .limit(5000);
    if (slotsError) throw new Error(slotsError.message);
    const ids = (slots ?? []).map((s) => s.id as string);
    const count = new Map<string, number>();
    for (let i = 0; i < ids.length; i += 200) {
      const { data: rows, error: bErr } = await supabase
        .from('bookings')
        .select('slot_id')
        .in('slot_id', ids.slice(i, i + 200))
        .neq('status', 'cancelled');
      if (bErr) throw new Error(bErr.message);
      for (const r of rows ?? []) count.set(r.slot_id as string, (count.get(r.slot_id as string) ?? 0) + 1);
    }
    const open: string[] = [];
    const full: string[] = [];
    for (const s of slots ?? []) {
      const shouldBeFull = (count.get(s.id as string) ?? 0) >= n;
      if (shouldBeFull && !s.is_booked) full.push(s.id as string);
      if (!shouldBeFull && s.is_booked) open.push(s.id as string);
    }
    for (const [list, value] of [
      [open, false],
      [full, true],
    ] as const) {
      for (let i = 0; i < list.length; i += 200) {
        const { error: uErr } = await supabase
          .from('doctor_availability')
          .update({ is_booked: value })
          .in('id', list.slice(i, i + 200));
        if (uErr) throw new Error(uErr.message);
      }
    }

    return NextResponse.json({ success: true, patients_per_slot: n, reopened: open.length, closed: full.length });
  } catch (err) {
    console.error('[doctor/availability/capacity] failed:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: T.failed[locale] }, { status: 500 });
  }
}
