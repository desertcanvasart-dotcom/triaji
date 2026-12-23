import { NextRequest, NextResponse } from 'next/server';
import { bookingsAwaitingPayment } from '@triaji/shared/lib/booking/awaiting-payment';
import { onlyDigits } from '@triaji/shared/constants/phone';
import { authenticateDoctorWorkspace, getDoctorServiceClient } from '@/lib/auth/doctor-account';
import { doctorPlaces } from '@/lib/doctor/locations';

export const dynamic = 'force-dynamic';

/**
 * GET /api/doctor/appointments — every booking of the signed-in doctor, for the
 * "كل المواعيد" page. Doctor and assistants.
 *
 * Query: status (pending|confirmed|completed|no_show|cancelled|all),
 *        from, to (YYYY-MM-DD, clinic calendar days), q (name or phone), page (1…),
 *        location (one of the doctor's places, migration 095).
 * appointment_datetime is a floating clinic wall clock, so the day bounds are
 * plain `T00:00:00Z` strings, like the day board.
 */

const STATUSES = ['pending', 'confirmed', 'completed', 'no_show', 'cancelled'] as const;
type Status = (typeof STATUSES)[number];
const PAGE_SIZE = 50;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const T = {
  unauthorized: { ar: 'سجّل دخولك الأول', en: 'Please sign in' },
  noProfile: { ar: 'حسابك لسه مش مربوط بملف طبيب', en: 'Your account is not linked to a doctor profile yet' },
  failed: { ar: 'حصل خطأ، حاول تاني', en: 'Something went wrong, please try again' },
} as const;

function nextDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const locale = sp.get('locale') === 'en' ? 'en' : 'ar';
  const account = await authenticateDoctorWorkspace(request);
  if (!account) return NextResponse.json({ error: T.unauthorized[locale] }, { status: 401 });
  if (!account.doctor_id) return NextResponse.json({ error: T.noProfile[locale] }, { status: 400 });

  const status = sp.get('status') ?? 'all';
  const from = sp.get('from') ?? '';
  const to = sp.get('to') ?? '';
  const q = (sp.get('q') ?? '').trim().slice(0, 60);
  const page = Math.max(1, Math.min(200, Math.floor(Number(sp.get('page')) || 1)));
  const location = sp.get('location') ?? '';

  const supabase = getDoctorServiceClient();
  const places = await doctorPlaces(supabase, account.doctor_id);
  const locationFilter = UUID_RE.test(location) && places.some((p) => p.id === location) ? location : null;

  // A search matches the booking's own patient (name or phone digits), inside
  // this doctor's bookings only.
  let patientFilter: string | null = null;
  if (q) {
    const digits = onlyDigits(q);
    const safe = q.replace(/[%,().*]/g, ' ').trim();
    const filters: string[] = [];
    if (safe) filters.push(`name_ar.ilike.*${safe}*`);
    if (digits.length >= 3) filters.push(`phone_number.ilike.*${digits}*`);
    if (filters.length === 0) {
      return NextResponse.json({ rows: [], total: 0, page, page_size: PAGE_SIZE, counts: emptyCounts(), locations: [] });
    }
    patientFilter = filters.join(',');
  }
  const patientsEmbed = patientFilter ? 'patients!inner' : 'patients';

  const base = () => {
    let query = supabase
      .from('bookings')
      .select(`id, ${patientsEmbed}(id)`, { count: 'exact', head: true })
      .eq('doctor_id', account.doctor_id!);
    if (DAY_RE.test(from)) query = query.gte('appointment_datetime', `${from}T00:00:00.000Z`);
    if (DAY_RE.test(to)) query = query.lt('appointment_datetime', `${nextDay(to)}T00:00:00.000Z`);
    if (patientFilter) query = query.or(patientFilter, { referencedTable: 'patients' });
    if (locationFilter) query = query.eq('location_id', locationFilter);
    return query;
  };

  let list = supabase
    .from('bookings')
    .select(
      `id, appointment_datetime, appointment_type, status, cancellation_reason, cancelled_by, booked_by_role, location_id, ${patientsEmbed}(name_ar, phone_number)`,
      { count: 'exact' }
    )
    .eq('doctor_id', account.doctor_id);
  if (DAY_RE.test(from)) list = list.gte('appointment_datetime', `${from}T00:00:00.000Z`);
  if (DAY_RE.test(to)) list = list.lt('appointment_datetime', `${nextDay(to)}T00:00:00.000Z`);
  if (patientFilter) list = list.or(patientFilter, { referencedTable: 'patients' });
  if (locationFilter) list = list.eq('location_id', locationFilter);
  if ((STATUSES as readonly string[]).includes(status)) list = list.eq('status', status);
  // Newest first; an upcoming list (from = today) reads better soonest first.
  const ascending = DAY_RE.test(from) && !DAY_RE.test(to);
  list = list
    .order('appointment_datetime', { ascending })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);

  const [listRes, ...countRes] = await Promise.all([list, ...STATUSES.map((s) => base().eq('status', s))]);
  if (listRes.error) {
    console.error('[doctor/appointments] list failed:', listRes.error.message);
    return NextResponse.json({ error: T.failed[locale] }, { status: 500 });
  }

  const counts = emptyCounts();
  STATUSES.forEach((s, i) => {
    counts[s] = countRes[i]?.count ?? 0;
  });

  const awaiting = await bookingsAwaitingPayment(supabase, listRes.data as unknown as { id: string; status: string }[]);
  const rows = (listRes.data ?? []).map((b) => {
    const p = (Array.isArray(b.patients) ? b.patients[0] : b.patients) as
      | { name_ar: string | null; phone_number: string | null }
      | null;
    return {
      id: b.id as string,
      appointment_datetime: b.appointment_datetime as string,
      appointment_type: b.appointment_type as string | null,
      status: b.status as Status,
      awaiting_payment: awaiting.has(b.id as string),
      cancellation_reason: (b.cancellation_reason as string | null) ?? null,
      cancelled_by: (b.cancelled_by as string | null) ?? null,
      booked_by_role: (b.booked_by_role as string | null) ?? null,
      patient_name: p?.name_ar ?? null,
      patient_phone: p?.phone_number ?? null,
      location_id: (b.location_id as string | null) ?? null,
    };
  });

  const locations = places.map((p) => ({ id: p.id, name_ar: p.name_ar, name_en: p.name_en, is_main: p.is_main }));
  return NextResponse.json({ rows, total: listRes.count ?? rows.length, page, page_size: PAGE_SIZE, counts, locations });
}

function emptyCounts(): Record<Status, number> {
  return { pending: 0, confirmed: 0, completed: 0, no_show: 0, cancelled: 0 };
}
